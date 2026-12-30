"""사진 열기 — 카메라 원본(원본 크기 JPG)도 그대로 받게: 회전 정보(EXIF)를 적용하고, Adobe RGB · Display P3 등은 sRGB 로 바꿈
(색 정보가 없는 사진 · 이미 sRGB 인 사진은 화소 그대로) — paper_flat.py · neutral_pot.py · web_photo.py 가 함께 씀
"""
import io
from PIL import Image, ImageCms, ImageOps

Image.MAX_IMAGE_PIXELS = None


def open_srgb(path):
    im = Image.open(path)
    icc = im.info.get('icc_profile')
    im = ImageOps.exif_transpose(im)
    if icc:
        try:
            prof = ImageCms.ImageCmsProfile(io.BytesIO(icc))
            if 'srgb' not in ImageCms.getProfileDescription(prof).lower():
                return ImageCms.profileToProfile(im, prof, ImageCms.createProfile('sRGB'), outputMode='RGB')
        except ImageCms.PyCMSError as e:
            print('색 프로필을 읽지 못해 그대로 씀:', e)
    return im.convert('RGB')
