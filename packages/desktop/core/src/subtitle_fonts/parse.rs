use ttf_parser::{Face, PlatformId, name_id};

pub const MAX_BYTES: usize = 4 * 1024 * 1024;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Kind {
    TrueType,
    OpenType,
}

impl Kind {
    pub fn extension(self) -> &'static str {
        match self {
            Self::TrueType => "ttf",
            Self::OpenType => "otf",
        }
    }
}

#[derive(Debug, Eq, PartialEq)]
pub struct Font {
    pub kind: Kind,
    pub family: String,
}

pub fn inspect(bytes: &[u8]) -> Result<Font, &'static str> {
    if bytes.len() < 12 || bytes.len() > MAX_BYTES {
        return Err("font-size");
    }
    let kind = match &bytes[..4] {
        b"\x00\x01\x00\x00" => Kind::TrueType,
        b"OTTO" => Kind::OpenType,
        _ => return Err("font-format"), // No collections, WOFF or SVG.
    };
    let face = Face::parse(bytes, 0).map_err(|_| "font-format")?;
    let tables = face.raw_face();
    let supported_outline = match kind {
        Kind::TrueType => {
            tables.table(ttf_parser::Tag::from_bytes(b"glyf")).is_some()
                && tables.table(ttf_parser::Tag::from_bytes(b"loca")).is_some()
        }
        Kind::OpenType => {
            tables.table(ttf_parser::Tag::from_bytes(b"CFF ")).is_some()
                || tables.table(ttf_parser::Tag::from_bytes(b"CFF2")).is_some()
        }
    };
    if !supported_outline || face.number_of_glyphs() < 2 || face.tables().cmap.is_none() {
        return Err("font-format");
    }
    // Existing subtitle preferences and the native player accept the same
    // bounded family-name alphabet. Never infer the family from the path.
    for id in [name_id::FAMILY, name_id::TYPOGRAPHIC_FAMILY] {
        for platform in [PlatformId::Windows, PlatformId::Unicode] {
            for name in face
                .names()
                .into_iter()
                .filter(|n| n.name_id == id && n.platform_id == platform)
            {
                if name.name.len() > 256 {
                    continue;
                }
                let Some(family) = name.to_string() else {
                    continue;
                };
                let family = family.trim();
                if !family.is_empty()
                    && family.encode_utf16().count() <= 64
                    && family
                        .chars()
                        .all(|c| c.is_alphanumeric() || matches!(c, ' ' | '_' | '-' | '.'))
                {
                    return Ok(Font {
                        kind,
                        family: family.into(),
                    });
                }
            }
        }
    }
    Err("font-family")
}
