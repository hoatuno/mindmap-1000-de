# Mindmap Tiếng Đức 2D Vô Cực — Top 1.000 Từ Phổ Biến (Lenguia)

Ứng dụng học từ vựng tiếng Đức dạng **bảng trắng Mindmap 2D vô cực** (kéo/pan và phóng to/thu nhỏ như Miro / XMind / Obsidian Canvas, zero-CDN, không animation gây rối mắt), trực quan hóa **chính xác 1.000 từ phổ biến nhất `#1–#1000` từ Lenguia** qua **16 cụm chủ đề** với **bộ giải bố cục Spatial-Hash AABB 0 chồng lấn**.

## Tính năng chính
- **Bản đồ Mindmap 2D vô cực (1.000 từ)**: Nhánh cây từ gốc trung tâm (`🇩🇪 Top 1.000 Tiếng Đức`) tỏa ra 16 cụm chủ đề (2 vòng đồng tâm) và 1.000 ô từ không chồng lấn, kèm lớp `#mindmap-edges-active` làm sáng tức thì các đường nối ngữ nghĩa (`Họ từ`, `Trái nghĩa`, `Cụm đi cùng`, `Cùng chủ đề`).
- **Pan & Zoom mượt mà**: Kéo chuột / chạm 1 ngón để di chuyển bản đồ, cuộn chuột / chụm 2 ngón hoặc dùng nút `− / + / ⊡ Toàn bộ / 🎯 Trung tâm` để thu phóng (`8% – 220%`). Bấm vào bất kỳ từ nào để tự động đưa từ đó vào giữa khung nhìn mà giữ nguyên mức zoom hiện tại.
- **Lọc đa chiều**: Tìm kiếm tức thì `#1–#1000`, nhảy cụm chủ đề, lọc trình độ `CEFR` (`A1`/`A2`/`B1`/`B2`), lọc 8 màu loại từ, chế độ `👁️ Tự nhớ`, `🎵 Âm` liên tưởng Web Audio SFX + 1.000 MP3 bản địa tiếng Đức.

## Chạy cục bộ
```bash
python3 -m http.server 8080 --directory german-neural-mindmap-3d
```
Mở `http://localhost:8080` trên trình duyệt.
