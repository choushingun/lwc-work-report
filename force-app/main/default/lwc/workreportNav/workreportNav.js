import { LightningElement, wire } from 'lwc';
import { NavigationMixin, CurrentPageReference } from 'lightning/navigation';
import { PROFILE_CHANGE_EVENT, getSessionKey } from 'c/auth';
import { confirmLeave } from 'c/leaveGuard';
import { LOGOUT_URL, clearHeaderInfo, getMenuItems, loadHeaderInfo } from 'c/navMenu';

// 個人設定画面(Experience Builderのページ名)
const PERSONAL_SETTING_PAGE = 'personal_setting__c';
// モバイル(幅 48em 未満。CSSと同じ)
const MOBILE_QUERY = '(max-width: 47.9375em)';

export default class WorkreportNav extends NavigationMixin(LightningElement) {
  // ヘッダー情報を取得したセッションキー(ログイン・ログアウトでキーが変わった場合だけ取得し直す)
  checkedSessionKey;
  isLoggedIn = false;
  isManager = false;
  userName = '';
  // 写真(data URL。写真がない場合は人型アイコンを表示する)
  photoUrl;
  currentPath = '';
  logoutUrl = LOGOUT_URL;
  // モバイルで写真の吹き出し(個人設定・パスワード変更・ログアウト)を開いている
  isUserMenuOpen = false;
  // パスワード変更ダイアログの表示と、変更後の完了メッセージ(完了ダイアログで表示する)
  showPasswordDialog = false;
  passwordMessage = '';

  // 個人情報設定画面で写真などを変更したら、ヘッダー情報を取得し直す
  handleProfileChange = () => {
    clearHeaderInfo();
    this.checkedSessionKey = undefined;
    this.checkSession();
  };

  connectedCallback() {
    window.addEventListener(PROFILE_CHANGE_EVENT, this.handleProfileChange);
  }

  disconnectedCallback() {
    window.removeEventListener(PROFILE_CHANGE_EVENT, this.handleProfileChange);
  }

  // ページ移動のたびに呼ばれる(テーマのヘッダーに配置するため、画面を移動しても作り直されない)
  @wire(CurrentPageReference)
  setPageReference() {
    this.currentPath = window.location.pathname;
    this.isUserMenuOpen = false;
    this.showPasswordDialog = false;
    this.checkSession();
  }

  async checkSession() {
    const sessionKey = getSessionKey();
    if (sessionKey === this.checkedSessionKey) {
      return;
    }
    this.checkedSessionKey = sessionKey;
    const info = await loadHeaderInfo(sessionKey);
    // 取得中に別のセッションへ変わった場合は結果を使わない
    if (sessionKey !== this.checkedSessionKey) {
      return;
    }
    // セッションが無効(null)の場合はヘッダーを表示しない(ログイン画面への遷移は各画面で行う)
    this.isLoggedIn = !!info;
    this.isManager = info?.isManager === true;
    this.userName = info?.name ?? '';
    this.photoUrl = info?.photoUrl;
  }

  get photoTitle() {
    return this.photoUrl ? `${this.userName}(個人設定)` : '個人設定(写真はアップロードされていません)';
  }

  // PCは個人設定画面へ移動し、モバイルは写真の吹き出しを開閉する
  handlePhotoClick() {
    if (window.matchMedia(MOBILE_QUERY).matches) {
      this.isUserMenuOpen = !this.isUserMenuOpen;
      return;
    }
    this.handlePersonalSetting();
  }

  closeUserMenu() {
    this.isUserMenuOpen = false;
  }

  // Escキーで開いている吹き出しを閉じる
  handleKeyDown(event) {
    if (event.key === 'Escape') {
      this.closeUserMenu();
    }
  }

  // 入力画面で未保存の変更がある場合は、確認ダイアログで「はい」を選んだときだけ移動する
  handlePersonalSetting() {
    this.closeUserMenu();
    confirmLeave(() =>
      this[NavigationMixin.Navigate]({
        type: 'comm__namedPage',
        attributes: { name: PERSONAL_SETTING_PAGE }
      })
    );
  }

  // 画面を移動しないため、入力画面で未保存の変更があってもそのまま開く
  handlePasswordChange() {
    this.closeUserMenu();
    this.showPasswordDialog = true;
  }

  handlePasswordSuccess(event) {
    this.showPasswordDialog = false;
    this.passwordMessage = event.detail.message;
  }

  handlePasswordDialogClose() {
    this.showPasswordDialog = false;
  }

  handlePasswordMessageClose() {
    this.passwordMessage = '';
  }

  // ログアウトはメニューの右端に並べる(モバイルでは写真の吹き出しに入れる)
  get menuItems() {
    return [
      ...getMenuItems(this.currentPath, this.isManager),
      { key: LOGOUT_URL, label: 'ログアウト', url: LOGOUT_URL, isActive: false }
    ].map((item) => ({
      ...item,
      itemClass: item.isActive ? 'nav-item nav-item_active' : 'nav-item',
      ariaCurrent: item.isActive ? 'page' : null
    }));
  }

  handleClick(event) {
    event.preventDefault();
    const url = event.currentTarget.dataset.url;
    this.closeUserMenu();
    confirmLeave(() =>
      this[NavigationMixin.Navigate]({
        type: 'standard__webPage',
        attributes: { url }
      })
    );
  }
}
