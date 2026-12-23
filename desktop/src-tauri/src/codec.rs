use image::{
    codecs::{gif::GifDecoder, png::PngDecoder, webp::WebPDecoder},
    AnimationDecoder, DynamicImage, ImageFormat, ImageReader,
};
use std::io::Cursor;
fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}
fn encode(img: DynamicImage, ms: u32, out: &mut Vec<u8>) -> Result<(), String> {
    let mut b = Cursor::new(Vec::new());
    img.write_to(&mut b, ImageFormat::Png).map_err(err)?;
    let b = b.into_inner();
    if b.len() + out.len() > 128 * 1024 * 1024 {
        return Err("单次解码超过 128 MiB".into());
    }
    out.extend(ms.clamp(20, 6000).to_le_bytes());
    out.extend((b.len() as u32).to_le_bytes());
    out.extend(b);
    Ok(())
}
pub fn convert(b: &[u8]) -> Result<Vec<u8>, String> {
    let input = Cursor::new(b);
    let mut out = vec![];
    let fmt = image::guess_format(b).map_err(err)?;
    let (w, h) = ImageReader::with_format(input.clone(), fmt)
        .into_dimensions()
        .map_err(err)?;
    if w > 16384 || h > 16384 || w as u64 * h as u64 > 33554432 {
        return Err("图像过大".into());
    }
    let frames = match fmt {
        ImageFormat::Gif => Some(GifDecoder::new(input).map_err(err)?.into_frames()),
        ImageFormat::Png => {
            let dec = PngDecoder::new(input).map_err(err)?;
            if dec.is_apng().map_err(err)? {
                Some(dec.apng().map_err(err)?.into_frames())
            } else {
                None
            }
        }
        ImageFormat::WebP => {
            let dec = WebPDecoder::new(input).map_err(err)?;
            if dec.has_animation() {
                Some(dec.into_frames())
            } else {
                None
            }
        }
        _ => None,
    };
    if let Some(frames) = frames {
        for (i, f) in frames.enumerate() {
            if i >= 300 {
                return Err("每组最多 300 帧".into());
            }
            let f = f.map_err(err)?;
            let (n, d) = f.delay().numer_denom_ms();
            encode(
                DynamicImage::ImageRgba8(f.into_buffer()),
                n / d.max(1),
                &mut out,
            )?
        }
    } else {
        encode(image::load_from_memory(b).map_err(err)?, 120, &mut out)?
    }
    Ok(out)
}
#[tauri::command]
pub async fn decode(request: tauri::ipc::Request<'_>) -> Result<tauri::ipc::Response, String> {
    if let tauri::ipc::InvokeBody::Raw(data) = request.body() {
        return Ok(tauri::ipc::Response::new(convert(data)?));
    }
    Err("图片格式错误".into())
}
#[cfg(test)]
mod tests {
    #[test]
    fn webp() {
        let b = super::convert(include_bytes!("../../../Tests/two-frames.webp")).unwrap();
        assert_eq!(b[0], 120);
        let idx = u32::from_le_bytes(b[4..8].try_into().unwrap()) as usize + 8;
        assert_eq!(b[idx], 180);
    }
}
