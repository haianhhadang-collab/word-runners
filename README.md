# Word Runners

Game chạy đám đông người que cho trẻ học tiếng Anh. Trước mỗi ngã rẽ có 2 cổng, mỗi cổng mang một từ; bé nói đúng từ của cổng muốn đi thì đội rẽ sang đó và đông thêm. Cuối màn là trận đấu tốc độ: nhìn hình, nói tên tiếng Anh.

- Chơi trên web (Chrome máy tính hoặc Android): https://haianhhadang-collab.github.io/word-runners/
- Tải APK cho Android: mục [Releases](https://github.com/haianhhadang-collab/word-runners/releases/latest)

Giao diện theo không khí sổ tay phiêu lưu và sa bàn đảo đa giác nhìn chéo. Nhân vật, hình vẽ và tên game đều tự làm.

## Nội dung hiện có
- 22 chủ đề, 277 từ (sửa hoặc thêm ở `www/words.js`).
- Mỗi chủ đề 3 màn: Khởi động (6 cổng, 6 giây), Tăng tốc (8 cổng, 4,5 giây), Thử thách (10 cổng, 3,5 giây). Tổng 66 màn.
- 2 cách chơi: Đọc từ (cổng hiện chữ tiếng Anh) và Dịch từ (cổng hiện chữ tiếng Việt).
- Thời gian mỗi cổng tự điều chỉnh: nói nhanh liên tiếp thì rút ngắn, trượt thì nới ra.
- Không có micro: chạm vào cổng để chọn; trận cuối màn chuyển thành chọn 1 trong 2 đáp án.

## Thư mục
- `www/`: mã game (HTML, CSS, JS). Chạy thử trên máy tính: `node serve.js` rồi mở http://localhost:5173 bằng Chrome.
- `android/`: vỏ Android. WebView chạy `www/`, nhận giọng nói bằng SpeechRecognizer, đọc mẫu bằng TextToSpeech.
- `screenshots/`: ảnh chụp các màn hình.

## Build APK
Cần JDK 17 và Android SDK.
```
cd android
gradlew.bat assembleDebug
```
File ra: `android/app/build/outputs/apk/debug/app-debug.apk`. Bước build tự chép `www/` vào APK.

Nếu đường dẫn thư mục có dấu tiếng Việt, chạy `build-apk.ps1` (script tạm gán ổ đĩa ảo để Gradle chạy được).

## GitHub Actions
- Mỗi lần đẩy lên nhánh `main`: tự build APK (tải ở mục Artifacts của lượt chạy) và tự cập nhật bản web trên GitHub Pages.
- Đẩy một thẻ dạng `v*` (ví dụ `git tag v1.1` rồi `git push origin v1.1`): APK được đính vào bản phát hành của thẻ đó.

## Yêu cầu trên điện thoại
- Android 8.0 trở lên.
- Có dịch vụ nhận giọng nói của Google (ứng dụng Google hoặc Speech Recognition & Synthesis). Lần đầu mở app sẽ hỏi quyền micro.
- Nhận giọng nói thường cần mạng; nếu máy đã tải gói tiếng Anh ngoại tuyến thì chạy được không cần mạng.
