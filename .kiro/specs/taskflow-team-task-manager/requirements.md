# Requirements Document

## Introduction

TaskFlow là ứng dụng web quản lý công việc nhóm chạy hoàn toàn bằng HTML, CSS và JavaScript thuần, không yêu cầu máy chủ hay cài đặt. Giao diện hiển thị 3 cột trạng thái (Cần làm, Đang làm, Hoàn thành), cho phép tạo, xem, sửa, xóa công việc qua form trong modal, kéo-thả thẻ giữa các cột, tìm kiếm, lọc theo mức độ ưu tiên và xem thống kê. Toàn bộ dữ liệu được lưu trong LocalStorage của trình duyệt. Giao diện sử dụng ngôn ngữ tiếng Việt.

## Glossary

- **TaskFlow**: Ứng dụng web quản lý công việc nhóm được mô tả trong tài liệu này.
- **Công việc (Task)**: Một thẻ công việc gồm Tiêu đề, Mô tả, Người phụ trách (free-text), Mức độ ưu tiên (Thấp/Trung bình/Cao) và Hạn chót.
- **Người phụ trách**: Tên người chịu trách nhiệm cho công việc, nhập dạng văn bản tự do.
- **Mức độ ưu tiên (Priority)**: Một trong ba giá trị: Thấp, Trung bình, Cao.
- **Cột trạng thái (Status Column)**: Một trong ba cột: Cần làm, Đang làm, Hoàn thành.
- **Modal**: Cửa sổ hộp thoại trên trang dùng để hiển thị form thêm/sửa công việc.
- **LocalStorage**: Cơ chế lưu trữ của trình duyệt dùng để lưu trữ dữ liệu công việc.
- **Thẻ (Card)**: Thành phần giao diện hiển thị một công việc trong cột.
- **Kéo-thả (Drag-and-drop)**: Tương tác dùng chuột di chuyển thẻ từ cột này sang cột khác.

## Requirements

### Requirement 1: Quản lý công việc (CRUD)

**User Story:** As a thành viên nhóm, I want tạo, xem, sửa và xóa công việc với đầy đủ thông tin, so that công việc của nhóm được ghi nhận và cập nhật kịp thời.

#### Acceptance Criteria

1. WHEN người dùng nhấn nút tạo công việc, THE TaskFlow SHALL hiển thị modal chứa form với các trường Tiêu đề, Mô tả, Người phụ trách, Mức độ ưu tiên và Hạn chót.
2. WHEN người dùng điền form và xác nhận, THE TaskFlow SHALL tạo công việc mới với trạng thái "Cần làm" và thêm thẻ tương ứng vào cột Cần làm.
3. IF trường Tiêu đề bị bỏ trống khi xác nhận form, THEN THE TaskFlow SHALL hiển thị thông báo lỗi tiếng Việt và không tạo/sửa công việc.
4. WHEN người dùng nhấn nút sửa trên một thẻ, THE TaskFlow SHALL mở modal với form chứa dữ liệu hiện tại của công việc đó và lưu thay đổi sau khi xác nhận.
5. WHEN người dùng nhấn nút xóa trên một thẻ, THE TaskFlow SHALL yêu cầu xác nhận trước khi xóa công việc và gỡ thẻ khỏi cột.
6. WHEN người dùng chọn Hạn chót, THE TaskFlow SHALL cung cấp bộ chọn ngày.
7. THE TaskFlow SHALL cho phép trường Mức độ ưu tiên nhận một trong ba giá trị: Thấp, Trung bình, Cao, với giá trị mặc định là Trung bình.

### Requirement 2: Bảng 3 cột và chuyển trạng thái

**User Story:** As a thành viên nhóm, I want thấy công việc trong 3 cột trạng thái và chuyển trạng thái dễ dàng, so that tôi nắm được tiến độ tổng thể.

#### Acceptance Criteria

1. THE TaskFlow SHALL hiển thị 3 cột trạng thái: Cần làm, Đang làm, Hoàn thành.
2. WHEN người dùng nhấn nút chuyển trạng thái trên một thẻ, THE TaskFlow SHALL chuyển công việc sang trạng thái liền kề tiếp theo tương ứng với nút được nhấn.
3. WHEN người dùng kéo một thẻ và thả vào một cột khác, THE TaskFlow SHALL cập nhật trạng thái của công việc theo cột đích và di chuyển thẻ đến cột đó.
4. THE TaskFlow SHALL hiển thị các nút chuyển trạng thái phù hợp theo vị trí hiện tại của thẻ (thẻ ở cột Hoàn thành không có nút tiến thêm).

### Requirement 3: Tìm kiếm và lọc

**User Story:** As a thành viên nhóm, I want tìm công việc theo tên hoặc người phụ trách và lọc theo mức độ ưu tiên, so that tôi tìm nhanh công việc cần xử lý.

#### Acceptance Criteria

1. WHEN người dùng nhập từ khóa vào ô tìm kiếm, THE TaskFlow SHALL hiển thị các thẻ có Tiêu đề hoặc Người phụ trách chứa từ khóa (không phân biệt hoa/thường) và ẩn các thẻ còn lại theo thời gian thực.
2. WHEN người dùng chọn một mức ưu tiên trong bộ lọc, THE TaskFlow SHALL chỉ hiển thị các thẻ có Mức độ ưu tiên khớp với lựa chọn.
3. WHEN cả tìm kiếm và lọc cùng áp dụng, THE TaskFlow SHALL chỉ hiển thị các thẻ thỏa mãn đồng thời cả hai điều kiện.
4. WHEN người dùng xóa từ khóa và đặt lại bộ lọc về "Tất cả", THE TaskFlow SHALL hiển thị lại toàn bộ thẻ.

### Requirement 4: Thống kê

**User Story:** As a trưởng nhóm, I want xem thanh thống kê phần trăm hoàn thành và số thẻ từng cột, so that tôi đánh giá tiến độ công việc của nhóm.

#### Acceptance Criteria

1. THE TaskFlow SHALL hiển thị số lượng thẻ của từng cột tại tiêu đề cột tương ứng.
2. THE TaskFlow SHALL hiển thị thanh tiến trình thể hiện phần trăm số công việc ở cột Hoàn thành trên tổng số công việc.
3. WHEN trạng thái của một công việc thay đổi, THE TaskFlow SHALL cập nhật số thẻ từng cột và phần trăm hoàn thành ngay lập tức.

### Requirement 5: Lưu trữ dữ liệu

**User Story:** As a người dùng, I want dữ liệu công việc được lưu tự động, so that tôi không mất dữ liệu khi tải lại trang.

#### Acceptance Criteria

1. WHEN một công việc được tạo, sửa, xóa hoặc chuyển trạng thái, THE TaskFlow SHALL lưu toàn bộ danh sách công việc vào LocalStorage ngay sau khi thay đổi.
2. WHEN người dùng tải lại trang, THE TaskFlow SHALL tải danh sách công việc từ LocalStorage và hiển thị các cột đúng như trạng thái đã lưu.
3. IF LocalStorage không có dữ liệu hoặc bị lỗi đọc, THEN THE TaskFlow SHALL khởi tạo danh sách công việc rỗng và vẫn hiển thị giao diện hoạt động bình thường.

### Requirement 6: Giao diện tiếng Việt

**User Story:** As a người dùng Việt Nam, I want toàn bộ giao diện bằng tiếng Việt, so that tôi sử dụng ứng dụng thuận tiện.

#### Acceptance Criteria

1. THE TaskFlow SHALL hiển thị toàn bộ nhãn, nút, thông báo và thông tin lỗi bằng tiếng Việt.
2. THE TaskFlow SHALL hoạt động trong các trình duyệt hiện đại chỉ bằng HTML, CSS và JavaScript thuần, không yêu cầu máy chủ hay kết nối backend.
