import { LightningElement, wire } from 'lwc';
import { NavigationMixin, CurrentPageReference } from 'lightning/navigation';
import { getSessionKey } from 'c/auth';
import { confirmLeave } from 'c/leaveGuard';
import { getMenuItems, loadHeaderInfo } from 'c/navMenu';

/**
 * モバイル(幅 48em 未満)で画面の下に固定するメニュー(PCではヘッダーの workreportNav を使う)。
 * 個人設定・パスワード変更・ログアウトは、ヘッダーの写真の吹き出しに入れる。
 */
export default class WorkreportTabBar extends NavigationMixin(LightningElement) {
  isLoggedIn = false;
  isManager = false;
  currentPath = '';

  // ページ移動のたびに呼ばれる(テーマのフッターに配置するため、画面を移動しても作り直されない)
  @wire(CurrentPageReference)
  setPageReference() {
    this.currentPath = window.location.pathname;
    this.checkSession();
  }

  async checkSession() {
    const sessionKey = getSessionKey();
    const info = await loadHeaderInfo(sessionKey);
    // 取得中に別のセッションへ変わった場合は結果を使わない
    if (sessionKey !== getSessionKey()) {
      return;
    }
    this.isLoggedIn = !!info;
    this.isManager = info?.isManager === true;
  }

  get tabs() {
    return getMenuItems(this.currentPath, this.isManager).map((item) => ({
      ...item,
      linkClass: item.isActive ? 'tab-link tab-link_active' : 'tab-link',
      ariaCurrent: item.isActive ? 'page' : null
    }));
  }

  // 入力画面で未保存の変更がある場合は、確認ダイアログで「はい」を選んだときだけ移動する
  handleClick(event) {
    event.preventDefault();
    const { url } = event.currentTarget.dataset;
    confirmLeave(() =>
      this[NavigationMixin.Navigate]({
        type: 'standard__webPage',
        attributes: { url }
      })
    );
  }
}
