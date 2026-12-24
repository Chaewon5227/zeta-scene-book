// 제타 화면이 바뀌면 이 파일의 값부터 확인하세요.
// 클래스 이름 대신 "화면에 어떻게 보이는지"를 기준으로 삼아 디자인 변경에 덜 민감해요.
var SCENE_CONFIG = {
  roomPath: /\/rooms\//,      // 대화방 주소
  minSnapshotSize: 240,       // 이보다 작은 이미지는 프로필로 보고 무시 (px)
  avatarSize: [20, 80],       // 프로필 이미지 크기 범위 (px)
  titleArea: 150,             // 대화방 제목을 찾을 화면 위쪽 높이 (px)
  maxLines: 40,               // 스냅샷 앞에서 모을 최대 문단 수
  maxScrollSteps: 12,         // 위로 스크롤하는 최대 횟수
  scrollWaitMs: 350,          // 스크롤 뒤 화면이 그려지길 기다리는 시간
  ignore: 'button,input,textarea,svg,script,style,header,nav,[contenteditable="true"],[role="dialog"],[role="tooltip"]'
};
