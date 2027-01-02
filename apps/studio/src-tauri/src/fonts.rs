//! The fonts on this computer: which families are installed, one font's bytes for the drawing engine, and glyph
//! outlines for Convert to Outlines. Font folders are read, never written, and nothing outside them is opened.
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use serde::Serialize;
use tauri::ipc::Response;
use ttf_parser::{Face, OutlineBuilder};

type Reply<T> = Result<T, String>;

/// Bigger font files than this are skipped. The largest families that ship with either system are well under it.
const MOST_BYTES: u64 = 64 * 1024 * 1024;

#[derive(Serialize)]
pub struct FontStyle {
    /// 100 to 900, as the weight is written everywhere else.
    weight: u16,
    italic: bool,
    /// What the font calls this style, such as "Condensed Bold".
    style: String,
    file: String,
    /// Which font of a collection file. Zero for a file holding one font.
    index: u32,
}

#[derive(Serialize)]
pub struct FontFamily {
    family: String,
    styles: Vec<FontStyle>,
}

/// Where each system keeps its fonts. A folder that is not there is passed over.
fn roots() -> Vec<PathBuf> {
    let mut out = Vec::new();
    #[cfg(target_os = "macos")]
    {
        out.push(PathBuf::from("/System/Library/Fonts"));
        out.push(PathBuf::from("/Library/Fonts"));
        if let Some(home) = std::env::var_os("HOME") {
            out.push(Path::new(&home).join("Library/Fonts"));
        }
    }
    #[cfg(target_os = "windows")]
    {
        if let Some(windows) = std::env::var_os("SystemRoot") {
            out.push(Path::new(&windows).join("Fonts"));
        }
        if let Some(local) = std::env::var_os("LOCALAPPDATA") {
            out.push(Path::new(&local).join("Microsoft/Windows/Fonts"));
        }
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        out.push(PathBuf::from("/usr/share/fonts"));
        out.push(PathBuf::from("/usr/local/share/fonts"));
        if let Some(home) = std::env::var_os("HOME") {
            out.push(Path::new(&home).join(".fonts"));
        }
    }
    out
}

fn is_font(path: &Path) -> bool {
    let name = path.extension().and_then(|e| e.to_str()).unwrap_or_default().to_ascii_lowercase();
    matches!(name.as_str(), "ttf" | "otf" | "ttc" | "otc")
}

/// Every font file under the font folders, a few folders deep. Links are followed by `read_dir` as files.
fn font_files() -> Vec<PathBuf> {
    let mut out = Vec::new();
    for root in roots() {
        let mut todo = vec![(root, 0u32)];
        while let Some((folder, depth)) = todo.pop() {
            let entries = match fs::read_dir(&folder) {
                Ok(entries) => entries,
                Err(_) => continue,
            };
            for entry in entries.flatten() {
                let path = entry.path();
                let folder = entry.file_type().map(|kind| kind.is_dir()).unwrap_or(false);
                if folder {
                    if depth < 3 {
                        todo.push((path, depth + 1));
                    }
                } else if is_font(&path) && entry.metadata().map(|m| m.len() <= MOST_BYTES).unwrap_or(false) {
                    out.push(path);
                }
            }
        }
    }
    out
}

/// The Macintosh platform's own encoding, which the fonts Apple has shipped the longest are named in. Only the plain
/// letters are read, which is all a family name needs; anything else leaves the name to another row of the table.
fn mac_roman(bytes: &[u8]) -> Option<String> {
    bytes.iter().map(|&b| if b.is_ascii_graphic() || b == b' ' { Some(char::from(b)) } else { None }).collect()
}

/// A name from the font's own name table, in English where the font offers it. Unicode rows are read first, then the
/// Macintosh rows, which is where Helvetica, Menlo and the other long-shipped Apple fonts keep their names.
fn name_of(face: &Face, wanted: u16) -> Option<String> {
    let names = face.names();
    let mut found: Option<String> = None;
    let mut mac: Option<String> = None;
    for index in 0..names.len() {
        let name = match names.get(index) {
            Some(name) => name,
            None => continue,
        };
        if name.name_id != wanted {
            continue;
        }
        let text = if name.is_unicode() {
            name.to_string()
        } else if name.platform_id == ttf_parser::PlatformId::Macintosh && name.encoding_id == 0 {
            mac_roman(name.name)
        } else {
            None
        };
        let text = match text {
            Some(text) if !text.trim().is_empty() => text,
            _ => continue,
        };
        if !name.is_unicode() {
            mac.get_or_insert(text);
            continue;
        }
        // 0x409 is American English, which is the one nearly every font carries.
        if name.language_id == 0x409 {
            return Some(text);
        }
        found.get_or_insert(text);
    }
    found.or(mac)
}

/// The family and style a font belongs under. The typographic names win, so weights of one family stay together.
fn family_and_style(face: &Face) -> Option<(String, String)> {
    use ttf_parser::name_id::{FAMILY, SUBFAMILY, TYPOGRAPHIC_FAMILY, TYPOGRAPHIC_SUBFAMILY};
    let family = name_of(face, TYPOGRAPHIC_FAMILY).or_else(|| name_of(face, FAMILY))?;
    let style = name_of(face, TYPOGRAPHIC_SUBFAMILY)
        .or_else(|| name_of(face, SUBFAMILY))
        .unwrap_or_else(|| "Regular".to_string());
    Some((family, style))
}

/// The weight, as 100 to 900. A font with no weight of its own, or one outside that range, is read from its style
/// name instead, which is what every other program does with these.
fn weight_of(face: &Face, style: &str) -> u16 {
    let stated = face.weight().to_number();
    if (100..=1000).contains(&stated) {
        return stated;
    }
    let lower = style.to_ascii_lowercase();
    if lower.contains("black") || lower.contains("heavy") {
        900
    } else if lower.contains("bold") {
        700
    } else if lower.contains("light") || lower.contains("thin") {
        300
    } else {
        400
    }
}

fn fonts_in(path: &Path, data: &[u8], out: &mut BTreeMap<String, Vec<FontStyle>>) {
    let count = ttf_parser::fonts_in_collection(data).unwrap_or(1);
    for index in 0..count {
        let face = match Face::parse(data, index) {
            Ok(face) => face,
            Err(_) => continue,
        };
        let Some((family, style)) = family_and_style(&face) else { continue };
        // A family whose name starts with a dot is one the system draws its own interface with, not one to pick.
        if family.starts_with('.') {
            continue;
        }
        out.entry(family).or_default().push(FontStyle {
            weight: weight_of(&face, &style),
            italic: face.is_italic() || face.is_oblique(),
            style,
            file: path.to_string_lossy().into_owned(),
            index,
        });
    }
}

/// Every family installed, with the styles of each, sorted by name.
#[tauri::command(async)]
pub fn list_fonts() -> Reply<Vec<FontFamily>> {
    let mut found: BTreeMap<String, Vec<FontStyle>> = BTreeMap::new();
    for path in font_files() {
        if let Ok(data) = fs::read(&path) {
            fonts_in(&path, &data, &mut found);
        }
    }
    Ok(found
        .into_iter()
        .map(|(family, mut styles)| {
            styles.sort_by_key(|a| (a.weight, a.italic));
            FontFamily { family, styles }
        })
        .collect())
}

/// Reads a font file, which must be one of the files `list_fonts` offered.
fn font_bytes(file: &str) -> Reply<Vec<u8>> {
    let path = Path::new(file);
    if !is_font(path) {
        return Err(format!("Not a font file: {file}"));
    }
    let real = fs::canonicalize(path).map_err(|e| format!("Could not find the font \"{file}\". {e}"))?;
    let inside = roots().into_iter().filter_map(|root| fs::canonicalize(root).ok()).any(|root| real.starts_with(&root));
    if !inside {
        return Err(format!("That font is not in a font folder: {file}"));
    }
    if fs::metadata(&real).map(|m| m.len() > MOST_BYTES).unwrap_or(true) {
        return Err(format!("That font is too large to read: {file}"));
    }
    fs::read(&real).map_err(|e| format!("Could not read the font \"{file}\". {e}"))
}

/// Reads four bytes as a number, in the order font files are written.
fn be32(data: &[u8], at: usize) -> Option<u32> {
    let bytes: [u8; 4] = data.get(at..at + 4)?.try_into().ok()?;
    Some(u32::from_be_bytes(bytes))
}

fn be16(data: &[u8], at: usize) -> Option<u16> {
    let bytes: [u8; 2] = data.get(at..at + 2)?.try_into().ok()?;
    Some(u16::from_be_bytes(bytes))
}

/// One font of a collection file, written out as a file of its own.
///
/// A collection holds several fonts that share their tables, and the drawing engine takes only the first font of a
/// file. Helvetica Bold and most of the other weights Apple ships live further in, so the font asked for is copied
/// out with its own table directory, which makes an ordinary font file of it.
fn one_of_collection(data: &[u8], index: u32) -> Option<Vec<u8>> {
    let count = ttf_parser::fonts_in_collection(data)?;
    if index >= count {
        return None;
    }
    let directory = be32(data, 12 + index as usize * 4)? as usize;
    let tables = be16(data, directory + 4)? as usize;
    let mut records = Vec::with_capacity(tables);
    for table in 0..tables {
        let at = directory + 12 + table * 16;
        let tag = data.get(at..at + 4)?.to_vec();
        let checksum = be32(data, at + 4)?;
        let from = be32(data, at + 8)? as usize;
        let length = be32(data, at + 12)? as usize;
        records.push((tag, checksum, data.get(from..from + length)?));
    }
    // The three numbers after the table count are a search hint every reader works out for itself.
    let span = 2u16.pow(u16::try_from(tables).ok()?.ilog2()) * 16;
    let mut out = Vec::new();
    out.extend_from_slice(&be32(data, directory)?.to_be_bytes());
    out.extend_from_slice(&u16::try_from(tables).ok()?.to_be_bytes());
    out.extend_from_slice(&span.to_be_bytes());
    out.extend_from_slice(&u16::try_from(tables).ok()?.ilog2().to_be_bytes()[2..]);
    out.extend_from_slice(&(u16::try_from(tables).ok()? * 16 - span).to_be_bytes());
    let mut at = 12 + records.len() * 16;
    for (tag, checksum, table) in &records {
        out.extend_from_slice(tag);
        out.extend_from_slice(&checksum.to_be_bytes());
        out.extend_from_slice(&u32::try_from(at).ok()?.to_be_bytes());
        out.extend_from_slice(&u32::try_from(table.len()).ok()?.to_be_bytes());
        at += table.len().next_multiple_of(4);
    }
    for (_, _, table) in &records {
        out.extend_from_slice(table);
        out.resize(out.len().next_multiple_of(4), 0);
    }
    Some(out)
}

/// A font's bytes, for the drawing engine to make a typeface from. One font of a collection comes out on its own.
#[tauri::command(async)]
pub fn read_font(file: String, index: u32) -> Reply<Response> {
    let data = font_bytes(&file)?;
    if index == 0 {
        return Ok(Response::new(data));
    }
    match one_of_collection(&data, index) {
        Some(one) => Ok(Response::new(one)),
        None => Err(format!("Font {index} is not in \"{file}\".")),
    }
}

/// Builds an SVG path as the outline is walked. Font units go out as fractions of an em, with y down as the canvas has
/// it, so one outline serves any size.
struct Outline {
    d: String,
    scale: f32,
}

impl Outline {
    fn put(&mut self, command: char, points: &[f32]) {
        self.d.push(command);
        for (index, value) in points.iter().enumerate() {
            if index > 0 {
                self.d.push(' ');
            }
            self.d.push_str(&format!("{:.4}", value));
        }
    }

    fn x(&self, value: f32) -> f32 {
        value * self.scale
    }

    fn y(&self, value: f32) -> f32 {
        -value * self.scale
    }
}

impl OutlineBuilder for Outline {
    fn move_to(&mut self, x: f32, y: f32) {
        let (x, y) = (self.x(x), self.y(y));
        self.put('M', &[x, y]);
    }

    fn line_to(&mut self, x: f32, y: f32) {
        let (x, y) = (self.x(x), self.y(y));
        self.put('L', &[x, y]);
    }

    fn quad_to(&mut self, x1: f32, y1: f32, x: f32, y: f32) {
        let (x1, y1, x, y) = (self.x(x1), self.y(y1), self.x(x), self.y(y));
        self.put('Q', &[x1, y1, x, y]);
    }

    fn curve_to(&mut self, x1: f32, y1: f32, x2: f32, y2: f32, x: f32, y: f32) {
        let (x1, y1, x2, y2, x, y) = (self.x(x1), self.y(y1), self.x(x2), self.y(y2), self.x(x), self.y(y));
        self.put('C', &[x1, y1, x2, y2, x, y]);
    }

    fn close(&mut self) {
        self.d.push('Z');
    }
}

/// The outline of each glyph asked for, as SVG path data in fractions of an em. A glyph with no outline, such as a
/// space or one the font draws as a picture, comes back empty.
#[tauri::command(async)]
pub fn glyph_outlines(file: String, index: u32, glyphs: Vec<u16>) -> Reply<Vec<String>> {
    let data = font_bytes(&file)?;
    let face = Face::parse(&data, index).map_err(|e| format!("Could not read the font \"{file}\". {e}"))?;
    let scale = 1.0 / f32::from(face.units_per_em());
    Ok(glyphs
        .into_iter()
        .map(|glyph| {
            let mut outline = Outline { d: String::new(), scale };
            face.outline_glyph(ttf_parser::GlyphId(glyph), &mut outline);
            outline.d
        })
        .collect())
}

#[cfg(test)]
mod tests {
    use super::{font_bytes, glyph_outlines, is_font, list_fonts, roots};
    use std::path::Path;

    #[test]
    fn a_font_is_copied_out_of_a_collection() {
        let collections: Vec<_> = super::font_files()
            .into_iter()
            .filter(|path| {
                std::fs::read(path).map(|d| ttf_parser::fonts_in_collection(&d).unwrap_or(1) > 1).unwrap_or(false)
            })
            .take(1)
            .collect();
        let Some(path) = collections.first() else { return }; // Nothing on this computer ships a collection.
        let data = std::fs::read(path).unwrap();
        let count = ttf_parser::fonts_in_collection(&data).unwrap();
        for index in 1..count.min(3) {
            let one = super::one_of_collection(&data, index).expect("a font of the collection");
            let copied = ttf_parser::Face::parse(&one, 0).expect("a font file of its own");
            let inside = ttf_parser::Face::parse(&data, index).unwrap();
            assert_eq!(super::family_and_style(&copied), super::family_and_style(&inside));
            assert_eq!(copied.number_of_glyphs(), inside.number_of_glyphs());
            assert!(ttf_parser::fonts_in_collection(&one).is_none(), "still a collection");
        }
        assert!(super::one_of_collection(&data, count).is_none());
    }

    #[test]
    fn only_font_files_are_read() {
        assert!(is_font(Path::new("/x/Helvetica.ttc")) && is_font(Path::new("/x/a.OTF")));
        assert!(!is_font(Path::new("/x/secrets.txt")) && !is_font(Path::new("/x/font")));
        assert!(font_bytes("/etc/hosts").is_err());
        assert!(font_bytes("/x/nothing-here.ttf").is_err());
    }

    #[test]
    fn the_families_on_this_computer_come_with_their_styles() {
        if roots().iter().all(|root| !root.exists()) {
            return; // A system with no font folders, such as a bare build container.
        }
        let families = list_fonts().unwrap();
        assert!(!families.is_empty(), "no font families were found");
        for family in &families {
            assert!(!family.family.trim().is_empty());
            assert!(!family.family.starts_with('.'), "a system font was listed: {}", family.family);
            assert!(!family.styles.is_empty());
            for style in &family.styles {
                assert!((100..=1000).contains(&style.weight), "odd weight {}", style.weight);
                assert!(is_font(Path::new(&style.file)));
            }
        }
        // Whatever is installed, a letter of the first family has an outline of its own.
        let style = &families[0].styles[0];
        let data = font_bytes(&style.file).unwrap();
        let face = ttf_parser::Face::parse(&data, style.index).unwrap();
        if let Some(glyph) = face.glyph_index('A') {
            let outlines = glyph_outlines(style.file.clone(), style.index, vec![glyph.0]).unwrap();
            let d = &outlines[0];
            assert!(d.starts_with('M') && d.ends_with('Z'), "not an outline: {d}");
        }
    }
}
