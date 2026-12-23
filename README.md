# NEST-CHILL
Manage orders on Food Apps

## Đăng nhập

Web yêu cầu đăng nhập bằng tài khoản Supabase có trong bảng `shop_members`. `/api/parse-order` và `/api/parse-menu` bắt buộc header `Authorization: Bearer <access_token>` (thiếu hoặc sai: `401`, không phải thành viên: `403`). Thêm thành viên trong SQL Editor của Supabase: `insert into public.shop_members (user_id) select id from auth.users where email = '...';`

## API đọc ảnh đơn bằng Vision AI

`POST /api/parse-order` là một Vercel Function đọc ảnh đơn Food App (GrabFood, ShopeeFood, beFood, Xanh SM) **và** các tài liệu dạng bảng như phiếu xuất kho/phiếu chuyển kho/bảng kê hàng hóa. Vision AI nhận diện cột tên hàng và số lượng, sau đó chuẩn hóa về JSON đúng cấu trúc dòng đơn mà `index.html` đang lưu. Ảnh không cần có giao diện Food App.

### Cài đặt

1. Trong Vercel, vào Project Settings > Environment Variables và cấu hình `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` để bật bộ đếm quota bắt buộc. Thiếu Redis, API sẽ fail-closed và không gọi Vision.
2. Cấu hình `GEMINI_API_KEY` từ Google AI Studio. Có thể cấu hình thêm `GROQ_API_KEY` và cặp `CLOUDFLARE_ACCOUNT_ID` + `CLOUDFLARE_API_TOKEN` làm fallback ở cấp provider. Router cố định theo thứ tự Gemini -> Groq -> Cloudflare. `AI_FREE_PROVIDERS` là tùy chọn: nếu được khai báo (ví dụ `gemini,groq`) thì chỉ các provider đó được gọi; nếu để trống/không khai báo, hệ thống dùng các provider đã có API key như phiên bản trước mốc 12h.
3. Gemini thử `gemini-3.6-flash` trước; nếu gặp quota (429), model không khả dụng (404), lỗi máy chủ (5xx), timeout/mạng hoặc đầu ra JSON không hợp lệ thì tự thử `gemini-3.5-flash-lite`. Hai model dùng chung `GEMINI_API_KEY`. Có thể đổi bằng `GEMINI_MODEL` và `GEMINI_FALLBACK_MODEL`, nhưng chỉ được chọn hai model trong allowlist của ứng dụng. Groq mặc định dùng `qwen/qwen3.8-27b` (tối đa 3 ảnh/request); Cloudflare dùng `@cf/meta/llama-3.2-11b-vision-instruct` (1 ảnh/request).
4. `GEMINI_MODEL` và `GEMINI_FALLBACK_MODEL` chỉ nhận model trong allowlist. `GROQ_VISION_MODEL` và `CLOUDFLARE_VISION_MODEL` là biến tùy chọn. `ALLOWED_ORIGINS` là tùy chọn (xem mục Bảo mật).
5. Deploy lại. Chạy thử cục bộ bằng `vercel dev` với file `.env.local` theo mẫu `.env.example`.

Bộ đếm Upstash Redis dùng lệnh Lua nguyên tử, đếm từng ảnh, chia sẻ giữa đọc đơn và đọc menu, tối đa 100 ảnh/ngày theo múi giờ Việt Nam và tự reset lúc 00:00. Nếu Redis không khả dụng, API từ chối xử lý. Khi Gemini lỗi phù hợp, router thử model Gemini dự phòng trước; nếu cả hai model Gemini thất bại mới chuyển sang Groq rồi Cloudflare. Một lượt đọc ảnh chỉ bị tính một lần vào quota 100 ảnh của ứng dụng, dù có thử model dự phòng; tuy nhiên mỗi lần gọi model vẫn tiêu thụ quota riêng của Google/provider tương ứng. Kết quả trả metadata `provider`, `model`, `fallback`, `model_fallback`, `usage` và `usage_limit`. Giới hạn 100 ảnh/ngày của app không thay thế quota của từng nhà cung cấp và không tự bảo đảm tài khoản đang ở Free Tier.

### Nhập đơn từ ảnh

Trên giao diện quản lý đơn, bấm **Nhập ảnh đơn** cạnh nút **Đơn mới**, chọn tối đa 4 ảnh của cùng một đơn/tài liệu (có thể dùng nhiều ảnh khi đơn bị cuộn dài hoặc phiếu có nhiều trang), rồi kiểm tra thông tin và cảnh báo AI trước khi lưu.

Ngoài Food App, hệ thống hỗ trợ phiếu xuất kho/phiếu chuyển kho và bảng kê có cột tên hàng + số lượng. Ví dụ cột `Tên vật tư, hàng hóa` được đọc thành tên món; cột `Số lượng` thành `qty`. Các cột số thứ tự, đơn vị tính, kho xuất và dòng `Tổng cộng` không được nhập thành món. Nếu tên hàng khớp tên hiển thị trong menu (ví dụ `Yến Bếp Rang 500ml`), hệ thống ánh xạ về món nội bộ và size tương ứng; nếu không khớp, vẫn giữ tên gốc để người dùng kiểm tra trước khi lưu. Phiếu kho được gắn ứng dụng `Khác`; ngày/giờ/mã đơn không có trên phiếu sẽ dùng mặc định hiện tại và hiển thị cảnh báo. Ảnh sẽ được thu nhỏ và gửi tới `/api/parse-order`; cần cấu hình ít nhất một nhà cung cấp Vision AI và deploy API trên Vercel. Chỉ hỗ trợ ảnh trình duyệt đọc được; ảnh HEIC cần chuyển sang JPEG trước.

### Nhập menu từ ảnh

Trên trang **Menu**, bấm **Nhập ảnh menu** ở đầu mục Danh sách món (hoặc kéo thả / dán Ctrl+V ảnh vào trang), chọn tối đa 4 ảnh của cùng một menu. Ảnh được gửi tới `/api/parse-menu` (cùng `GEMINI_API_KEY` với `/api/parse-order`), AI đọc ra danh sách món rồi mở hộp thoại để bạn kiểm tra:

- Món chưa có trong menu được thêm mới với tên, nhóm, giá theo size mà AI đọc được. Bạn sửa trực tiếp từng ô hoặc bỏ chọn món không muốn thêm.
- Món đã có (khớp theo tên hoặc tên hiển thị, không phân biệt hoa thường và dấu) chỉ được cập nhật giá theo size; tên, nhóm và tên hiển thị giữ nguyên. Giá cũ vẫn được giữ cho các đơn đã ghi nhận.
- Nhóm tùy chọn đọc được như Topping có thể gộp vào mục Tùy chọn đi kèm.
- Giá ghi theo nghìn đồng ("45") được hiểu là 45.000đ và có cảnh báo; giá không đọc được để 0đ và có cảnh báo; menu không ghi size dùng size "Mặc định".

Menu vẫn lưu trên trình duyệt (`localStorage`) như khi sửa tay. Chụp rõ chữ giá; menu rất dài nên chia thành nhiều ảnh.

### Ảnh sản phẩm

Ở trang **Thực đơn**, khi thêm hoặc sửa món, bấm **Chọn ảnh** trong mục *Ảnh sản phẩm* để tải ảnh sản phẩm vuông (ví dụ 1254×1254). Ảnh được tự cắt vuông ở giữa, thu nhỏ còn tối đa 640×640 (JPEG) rồi lưu cùng món trong `localStorage` và hiển thị trên thẻ món. Bấm **Xóa ảnh** để gỡ ảnh khỏi món.

`POST /api/parse-menu` nhận `{ images: [dataUrl, ...], menu: [{n, label}], groups: [...] }` (hai trường sau tùy chọn) và trả `{ ok, confidence, items: [{g, n, p, match}], extraOptions, warnings }`; `match` là tên món đã có trong menu nếu trùng, rỗng nếu là món mới. Mã lỗi tương tự bảng bên dưới, thêm `422 not_a_menu` (ảnh không phải menu) và `502 output_truncated` (menu quá dài, hãy chia ảnh).

### Gọi API đọc đơn

```js
const res = await fetch('/api/parse-order', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    image: dataUrl,        // "data:image/jpeg;base64,..."  (hoặc images: [...] tối đa 4 ảnh của cùng một đơn)
    menu: MENU,            // tùy chọn: menu hiện tại của app, mặc định dùng menu trong code
    ice: ICE,              // tùy chọn
    sweet: SWEET,          // tùy chọn
    extraOptions: EXTRA_OPTIONS // tùy chọn
  })
});
const data = await res.json();
```

Thành công (HTTP 200):

```json
{
  "ok": true,
  "order": {
    "documentType": "food_app_order",
    "code": "GF-2363", "app": "GrabFood", "date": "2026-12-14", "time": "08:15",
    "total": 125000, "note": "Giao nhanh giúp mình", "confidence": "high"
  },
  "lines": [
    {
      "code": "GF-2363", "app": "GrabFood", "date": "2026-12-14", "time": "08:15",
      "group": "GU NGỌT NGÀO", "item": "Matcha Nước Yến", "size": "700 ml",
      "ice": "Ít đá", "sweet": "Ngọt ít", "qty": 2,
      "note": "Giao nhanh giúp mình", "options": { "Topping": "Trân châu" }, "unitPrice": 88000
    }
  ],
  "warnings": [
    { "index": 0, "field": "size", "message": "Món \"...\" chưa xác định được size." }
  ],
  "provider": "gemini",
  "fallback": false,
  "model_fallback": false,
  "model": "gemini-3.6-flash",
  "usage": { "input_tokens": 1800, "output_tokens": 150 },
  "usage_limit": { "used": 1, "limit": 100, "reset_timezone": "Asia/Ho_Chi_Minh" }
}
```

- `lines` có sẵn các trường của một dòng đơn trong app. Frontend chỉ cần thêm `id` (`newId()`), `createdAt`, `status: 'Mới'` rồi gọi `saveLine`.
- `warnings` liệt kê chỗ cần người kiểm tra (`index` là vị trí trong `lines`, `null` nếu là lỗi của cả đơn). Nên hiển thị cho người dùng xác nhận trước khi lưu.
- Món không có trong menu vẫn được trả về, với `group: ""` và `unitPrice: 0`.
- Thiếu ngày hoặc giờ trong ảnh thì dùng ngày giờ hiện tại theo múi giờ Việt Nam và có cảnh báo.

Lỗi trả về `{ "ok": false, "error": "<mã>", "message": "<nội dung tiếng Việt>" }`:

| HTTP | `error` | Ý nghĩa |
| --- | --- | --- |
| 400 | `invalid_body`, `missing_image`, `too_many_images` | Body sai |
| 403 | `origin_not_allowed` | Origin không nằm trong `ALLOWED_ORIGINS` |
| 405 | `method_not_allowed` | Chỉ nhận POST |
| 413 | `image_too_large` | Ảnh quá lớn |
| 415 | `unsupported_image` | Không phải JPEG, PNG, WebP, GIF (không hỗ trợ HEIC) |
| 422 | `not_an_order` | Ảnh không phải màn hình đơn hàng |
| 429 / 502 / 503 / 504 | `rate_limited`, `upstream_error`, `vision_unavailable`, `upstream_timeout` | Các provider Vision AI đều lỗi, hết quota hoặc timeout |
| 500 | `server_not_configured` | Chưa cấu hình nhà cung cấp Vision AI |

### Lưu ý

- Vercel giới hạn body 4.5 MB. Trước khi gửi, nên thu nhỏ ảnh bằng canvas về cạnh dài khoảng 1600 px và xuất JPEG chất lượng 0.85. Cỡ này đủ để đọc chữ trên màn hình đơn.
- Bảo mật: endpoint này sử dụng quota API nên không nên để mở hoàn toàn. Đặt `ALLOWED_ORIGINS` là tên miền của app (origin phải khớp chính xác, ví dụ `https://nest-chill.vercel.app`) để chặn gọi từ trang web khác. Cách này không chặn được script tự gọi trực tiếp, vì vậy nên bật thêm Rate Limiting trong Vercel Firewall cho đường dẫn `/api/parse-order`, hoặc bật Deployment Protection nếu chỉ dùng nội bộ.
- Kết quả do AI đọc nên có thể sai ở ảnh mờ, bị che hoặc tiếng lóng. Luôn cho người dùng xem lại trước khi lưu.
