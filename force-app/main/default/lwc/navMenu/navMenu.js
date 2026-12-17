/**
 * メニューの共通処理(ヘッダーの workreportNav と、モバイルの下部タブバー workreportTabBar で使う)
 */
import basePath from '@salesforce/community/basePath';
import getHeaderInfo from '@salesforce/apex/HeaderController.getHeaderInfo';

// メニューの項目(サイトのURLのパス)。managerOnly の項目は管理職にだけ表示する
// subPaths : 項目の下の画面(表示中は項目を選択中として表示する)
// iconName : 下部タブバーのアイコン
// 標準のナビゲーションメニューは全員がゲストユーザーのため社員ごとに出し分けできず、自前のコンポーネントで表示する
const MENU_ITEMS = [
  {
    label: '勤務表',
    path: '/workreport-list',
    iconName: 'utility:event',
    // 勤務表参照・勤務表作成(編集)・勤務実績入力
    subPaths: ['/workreport-view', '/workreport-input', '/worktime-input']
  },
  { label: '勤務承認', path: '/approval-list', iconName: 'utility:approval', managerOnly: true },
  {
    label: '履歴書',
    path: '/resume',
    iconName: 'utility:identity',
    subPaths: ['/resume-contact-info', '/resume-skill', '/resume-project', '/resume-education']
  }
];

export const LOGOUT_URL = `${basePath}/workreport-logout`;

// 表示するメニューの項目を返す(isActive : 表示中の画面の項目)
export function getMenuItems(currentPath, isManager) {
  return MENU_ITEMS.filter((item) => !item.managerOnly || isManager).map((item) => ({
    key: item.path,
    label: item.label,
    iconName: item.iconName,
    url: `${basePath}${item.path}`,
    isActive: [item.path, ...(item.subPaths ?? [])].some((path) => currentPath === `${basePath}${path}`)
  }));
}

// 取得済みのヘッダー情報(ヘッダーと下部タブバーで Apex を二重に呼ばないよう、同じセッションの間は使い回す)
let cachedSessionKey;
let cachedInfo;

// 個人情報を変更したときに、次の loadHeaderInfo で取得し直す
export function clearHeaderInfo() {
  cachedSessionKey = undefined;
  cachedInfo = undefined;
}

// ログイン社員のヘッダー情報を返す(未ログイン・セッション無効・取得失敗の場合は null)
export function loadHeaderInfo(sessionKey) {
  if (!sessionKey) {
    return Promise.resolve(null);
  }
  if (sessionKey !== cachedSessionKey) {
    cachedSessionKey = sessionKey;
    cachedInfo = getHeaderInfo({ sessionKey }).catch(() => null);
  }
  return cachedInfo;
}
