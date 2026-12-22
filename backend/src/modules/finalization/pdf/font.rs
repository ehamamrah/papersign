//! Embedded Unicode TrueType fonts (DejaVu Sans), subset to the glyphs used and
//! written as Type0/CIDFontType2 fonts with Identity-H encoding and a ToUnicode
//! map, so any Latin, Greek or Cyrillic name renders and stays searchable.

use std::collections::BTreeMap;

use anyhow::Context;
use lopdf::{Dictionary, Document, Object, ObjectId, Stream, dictionary};
use subsetter::GlyphRemapper;
use ttf_parser::Face;

static REGULAR: &[u8] = include_bytes!("../../../../fonts/DejaVuSans.ttf");
static BOLD: &[u8] = include_bytes!("../../../../fonts/DejaVuSans-Bold.ttf");
static MONO: &[u8] = include_bytes!("../../../../fonts/DejaVuSansMono.ttf");

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FontKind {
    Regular,
    Bold,
    Mono,
}

pub struct EmbeddedFont {
    pub kind: FontKind,
    data: &'static [u8],
    face: Face<'static>,
    remapper: GlyphRemapper,
    /// new glyph id → text it stands for (for ToUnicode).
    unicode: BTreeMap<u16, String>,
    units_per_em: f64,
}

impl EmbeddedFont {
    pub fn new(kind: FontKind) -> Self {
        let data = match kind {
            FontKind::Regular => REGULAR,
            FontKind::Bold => BOLD,
            FontKind::Mono => MONO,
        };
        let face = Face::parse(data, 0).expect("bundled font parses");
        let units_per_em = face.units_per_em() as f64;
        Self {
            kind,
            data,
            face,
            remapper: GlyphRemapper::new(),
            unicode: BTreeMap::new(),
            units_per_em,
        }
    }

    fn base_name(&self) -> &'static str {
        match self.kind {
            FontKind::Regular => "DejaVuSans",
            FontKind::Bold => "DejaVuSans-Bold",
            FontKind::Mono => "DejaVuSansMono",
        }
    }

    fn original_glyph(&self, c: char) -> u16 {
        self.face
            .glyph_index(c)
            .or_else(|| self.face.glyph_index('?'))
            .map(|g| g.0)
            .unwrap_or(0)
    }

    /// Advance width of `text` at `size` points.
    pub fn width(&self, text: &str, size: f64) -> f64 {
        let units: f64 = text
            .chars()
            .map(|c| {
                self.face
                    .glyph_hor_advance(ttf_parser::GlyphId(self.original_glyph(c)))
                    .unwrap_or(0) as f64
            })
            .sum();
        units / self.units_per_em * size
    }

    /// Ascender above the baseline at `size`, in points.
    pub fn ascent(&self, size: f64) -> f64 {
        self.face.ascender() as f64 / self.units_per_em * size
    }

    /// Descender below the baseline at `size` (positive number), in points.
    pub fn descent(&self, size: f64) -> f64 {
        -(self.face.descender() as f64) / self.units_per_em * size
    }

    /// Encodes text as 2-byte (remapped) glyph ids for an Identity-H font.
    pub fn encode(&mut self, text: &str) -> Vec<u8> {
        let mut bytes = Vec::with_capacity(text.len() * 2);
        for c in text.chars() {
            if c.is_control() {
                continue;
            }
            let gid = self.remapper.remap(self.original_glyph(c));
            self.unicode.entry(gid).or_insert_with(|| c.to_string());
            bytes.extend_from_slice(&gid.to_be_bytes());
        }
        bytes
    }

    pub fn is_used(&self) -> bool {
        self.remapper.num_gids() > 1
    }

    /// Writes the subset font objects; `font_id` is the id the pages reference.
    pub fn write(&self, doc: &mut Document, font_id: ObjectId) -> anyhow::Result<()> {
        let subset = subsetter::subset(self.data, 0, &self.remapper)
            .map_err(|e| anyhow::anyhow!("font subsetting failed: {e:?}"))?;
        // Subset fonts get a six-letter tag derived from their contents.
        let tag: String = crate::platform::crypto::sha256(&subset)[..6]
            .iter()
            .map(|b| (b'A' + b % 26) as char)
            .collect();
        let name = format!("{tag}+{}", self.base_name());

        let file_id = doc.add_object(Stream::new(
            dictionary! { "Length1" => subset.len() as i64 },
            subset,
        ));
        let scale = 1000.0 / self.units_per_em;
        let bbox = self.face.global_bounding_box();
        let descriptor_id = doc.add_object(dictionary! {
            "Type" => "FontDescriptor",
            "FontName" => Object::Name(name.clone().into_bytes()),
            "Flags" => 32,
            "FontBBox" => vec![
                ((bbox.x_min as f64) * scale).into(),
                ((bbox.y_min as f64) * scale).into(),
                ((bbox.x_max as f64) * scale).into(),
                ((bbox.y_max as f64) * scale).into(),
            ],
            "ItalicAngle" => 0,
            "Ascent" => (self.face.ascender() as f64 * scale) as i64,
            "Descent" => (self.face.descender() as f64 * scale) as i64,
            "CapHeight" => (self.face.capital_height().unwrap_or(self.face.ascender()) as f64 * scale) as i64,
            "StemV" => 80,
            "FontFile2" => file_id,
        });

        // /W [ new_gid [width] ... ] for every glyph in the subset.
        let mut widths = Vec::new();
        for (new_gid, old_gid) in self.remapper.remapped_gids().enumerate() {
            let advance = self
                .face
                .glyph_hor_advance(ttf_parser::GlyphId(old_gid))
                .unwrap_or(0) as f64;
            widths.push(Object::Integer(new_gid as i64));
            widths.push(Object::Array(vec![Object::Real((advance * scale).round())]));
        }

        let cid_font_id = doc.add_object(dictionary! {
            "Type" => "Font",
            "Subtype" => "CIDFontType2",
            "BaseFont" => Object::Name(name.clone().into_bytes()),
            "CIDSystemInfo" => dictionary! {
                "Registry" => Object::string_literal("Adobe"),
                "Ordering" => Object::string_literal("Identity"),
                "Supplement" => 0,
            },
            "FontDescriptor" => descriptor_id,
            "DW" => 500,
            "W" => widths,
            "CIDToGIDMap" => "Identity",
        });

        let to_unicode_id = doc.add_object(Stream::new(Dictionary::new(), self.to_unicode_cmap()));

        doc.objects.insert(
            font_id,
            Object::Dictionary(dictionary! {
                "Type" => "Font",
                "Subtype" => "Type0",
                "BaseFont" => Object::Name(name.into_bytes()),
                "Encoding" => "Identity-H",
                "DescendantFonts" => vec![cid_font_id.into()],
                "ToUnicode" => to_unicode_id,
            }),
        );
        Ok(())
    }

    fn to_unicode_cmap(&self) -> Vec<u8> {
        let mut entries = String::new();
        let pairs: Vec<_> = self.unicode.iter().collect();
        for chunk in pairs.chunks(100) {
            entries.push_str(&format!("{} beginbfchar\n", chunk.len()));
            for (gid, text) in chunk {
                let utf16: String = text.encode_utf16().map(|u| format!("{u:04X}")).collect();
                entries.push_str(&format!("<{gid:04X}> <{utf16}>\n"));
            }
            entries.push_str("endbfchar\n");
        }
        format!(
            "/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n\
             /CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n\
             /CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n\
             1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n\
             {entries}endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n"
        )
        .into_bytes()
    }
}

/// The three fonts of a document, created lazily and written once at the end.
pub struct FontSet {
    pub fonts: Vec<(EmbeddedFont, ObjectId)>,
}

impl FontSet {
    pub fn new(doc: &mut Document) -> Self {
        let fonts = [FontKind::Regular, FontKind::Bold, FontKind::Mono]
            .into_iter()
            .map(|k| (EmbeddedFont::new(k), doc.new_object_id()))
            .collect();
        Self { fonts }
    }

    pub fn get(&mut self, kind: FontKind) -> &mut EmbeddedFont {
        &mut self
            .fonts
            .iter_mut()
            .find(|(f, _)| f.kind == kind)
            .expect("all kinds present")
            .0
    }

    pub fn id(&self, kind: FontKind) -> ObjectId {
        self.fonts
            .iter()
            .find(|(f, _)| f.kind == kind)
            .map(|(_, id)| *id)
            .expect("all kinds present")
    }

    /// Resource name used in content streams.
    pub fn resource_name(kind: FontKind) -> &'static str {
        match kind {
            FontKind::Regular => "PSFontR",
            FontKind::Bold => "PSFontB",
            FontKind::Mono => "PSFontM",
        }
    }

    pub fn write(self, doc: &mut Document) -> anyhow::Result<()> {
        for (font, id) in &self.fonts {
            if font.is_used() {
                font.write(doc, *id)
                    .with_context(|| format!("embedding {:?}", font.kind))?;
            } else {
                // Keep references valid even if a font ended up unused.
                doc.objects.insert(
                    *id,
                    Object::Dictionary(dictionary! {
                        "Type" => "Font", "Subtype" => "Type1", "BaseFont" => "Helvetica",
                    }),
                );
            }
        }
        Ok(())
    }
}
