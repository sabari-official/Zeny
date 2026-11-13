import os
from PIL import Image

src_path = r"C:/Users/INFOFIX_COMPUTERS/.gemini/antigravity/brain/ea426500-8f90-4039-b7d5-9f38ccd62546/.user_uploaded/media_1794417609589_8f67d339.png"
if not os.path.exists(src_path):
    repo_root = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
    src_path = os.path.join(repo_root, "assets", "branding", "Futuristic Zeny Mail Logo.png")

im = Image.open(src_path)

# 1. Full logo (cropped to non-empty bounding box)
full_logo = im.crop(im.getbbox())

# 2. Extract emblem (top part above y=430)
emblem = im.crop((26, 6, 1000, 430))

# 3. Create square 512x512 icon with emblem centered
sq_512 = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
target_w, target_h = 490, 490
scale = min(target_w / emblem.width, target_h / emblem.height)
new_w, new_h = int(emblem.width * scale), int(emblem.height * scale)
scaled_emblem = emblem.resize((new_w, new_h), Image.Resampling.LANCZOS)
x_off = (512 - new_w) // 2
y_off = (512 - new_h) // 2
sq_512.paste(scaled_emblem, (x_off, y_off), scaled_emblem)

# Save to apps/desktop/public/
os.makedirs("apps/desktop/public", exist_ok=True)
full_logo.save("apps/desktop/public/zeny-logo.png", "PNG")
sq_512.save("apps/desktop/public/zeny-icon.png", "PNG")
sq_512.resize((32, 32), Image.Resampling.LANCZOS).save("apps/desktop/public/favicon.ico", "ICO")

# Save to apps/desktop/src/assets/
os.makedirs("apps/desktop/src/assets", exist_ok=True)
full_logo.save("apps/desktop/src/assets/zeny-logo.png", "PNG")
sq_512.save("apps/desktop/src/assets/zeny-icon.png", "PNG")

# Save to src-tauri/icons/
os.makedirs("src-tauri/icons", exist_ok=True)
sq_512.save("src-tauri/icons/icon.png", "PNG")

# Generate all Tauri Windows icon sizes
sizes = {
    "32x32.png": (32, 32),
    "64x64.png": (64, 64),
    "128x128.png": (128, 128),
    "128x128@2x.png": (256, 256),
    "Square30x30Logo.png": (30, 30),
    "Square44x44Logo.png": (44, 44),
    "Square71x71Logo.png": (71, 71),
    "Square89x89Logo.png": (89, 89),
    "Square107x107Logo.png": (107, 107),
    "Square142x142Logo.png": (142, 142),
    "Square150x150Logo.png": (150, 150),
    "Square284x284Logo.png": (284, 284),
    "Square310x310Logo.png": (310, 310),
    "StoreLogo.png": (50, 50),
}

for name, size in sizes.items():
    resized = sq_512.resize(size, Image.Resampling.LANCZOS)
    resized.save(os.path.join("src-tauri/icons", name), "PNG")

# Multi-resolution ICO file for Windows application & installer
sq_512.save(
    "src-tauri/icons/icon.ico",
    format="ICO",
    sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
)

print("All Zeny logo and icon assets generated successfully!")

