import { LightningElement } from 'lwc';
import { NavigationMixin } from 'lightning/navigation';
import getDetails from '@salesforce/apex/ResumeController.getDetails';
import getDetail from '@salesforce/apex/ResumeController.getDetail';
import saveDetail from '@salesforce/apex/ResumeController.saveDetail';
import deleteDetail from '@salesforce/apex/ResumeController.deleteDetail';
import getExportData from '@salesforce/apex/ResumeController.getExportData';
import { getSessionKey, isSessionInvalidError, redirectToLogin } from 'c/auth';
import { setLeaveGuard, clearLeaveGuard } from 'c/leaveGuard';
import { createResumeFile } from './resumeFile';

const SYSTEM_ERROR_MESSAGE = '処理に失敗しました。時間をおいて再度お試しください。';
const DEFAULT_PAGE_SIZE = 10;
const XLSX_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

// 履歴情報の各入力画面(Experience Builderのページ名)
const RESUME_MENUS = [
  {
    label: '基本情報',
    description: '氏名・性別・学歴・最寄駅など',
    icon: 'standard:avatar',
    page: 'resume_contact_info__c'
  },
  {
    label: '技術経験',
    description: '言語・DB・OS・フレームワークなどの経験レベル',
    icon: 'standard:skill',
    page: 'resume_skill__c'
  },
  {
    label: '仕事経験',
    description: 'マネジメント経験・作業経験・得意分野',
    icon: 'standard:work_type',
    page: 'resume_project__c'
  },
  {
    label: '語学資格',
    description: '語学能力・資格・研修',
    icon: 'standard:education',
    page: 'resume_education__c'
  }
];

// 履歴書ファイル名(職務履歴書-{姓名}_yyyyMM.xlsx。姓名は姓と名の間の空白を除く。年月は出力した年月)
function resumeFileName(shimei) {
  const now = new Date();
  const yearMonth = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
  const name = (shimei ?? '').replace(/\s/g, '');
  return `職務履歴書-${name}_${yearMonth}.xlsx`;
}

export default class Resume extends NavigationMixin(LightningElement) {
  details = [];
  pageNumber = 1;
  pageSize = DEFAULT_PAGE_SIZE;
  isLoading = false;
  // ログイン確認済み(確認できるまで画面を表示しない)
  isAuthenticated = false;
  errorMessage = '';
  resumeMenus = RESUME_MENUS;
  // 表示中のダイアログ(共通ダイアログで表示する。null は非表示)
  // { title, messages, confirmLabel, cancelLabel, isError, onConfirm(確定時の処理) }
  dialog = null;
  // 表示中の履歴詳細の入力ダイアログ(null は非表示)
  // { title, detail(ResumeController.DetailData), errorMessage, noticeMessage }
  detailDialog = null;
  // 画面を離れることを確認済み(遷移が終わるまで確認しない)
  isNavigating = false;

  // 入力ダイアログの入力中にメニュー・ブラウザやタブを閉じるなどで画面を離れるときの確認
  leaveGuard = {
    isDirty: () => !this.isNavigating && this.isDetailDialogChanged(),
    confirmLeave: (onLeave) => {
      this.dialog = {
        title: '入力内容の破棄',
        messages: ['入力内容を破棄して画面を移動しますか？', '保存されていない内容は失われます。'],
        confirmLabel: 'はい',
        cancelLabel: 'いいえ',
        onConfirm: () => {
          this.isNavigating = true;
          onLeave();
        }
      };
    }
  };

  connectedCallback() {
    setLeaveGuard(this.leaveGuard);
    if (!getSessionKey()) {
      redirectToLogin(this);
      return;
    }
    this.callApex(() => this.fetchDetails());
  }

  disconnectedCallback() {
    clearLeaveGuard(this.leaveGuard);
  }

  get sessionKey() {
    return getSessionKey();
  }

  get showPageError() {
    return !this.isAuthenticated && this.errorMessage;
  }

  get totalPages() {
    return Math.max(1, Math.ceil(this.details.length / this.pageSize));
  }

  get displayDetails() {
    const start = (this.pageNumber - 1) * this.pageSize;
    // 番号は一覧全体での通し番号(履歴書出力の業務履歴の番号と同じ)。業種は未入力の場合「-」にする(履歴書出力と同じ)。
    // システム名は1行目だけを表示する
    return this.details.slice(start, start + this.pageSize).map((detail, index) => ({
      ...detail,
      no: start + index + 1,
      industryTypeLabel: detail.IndustryType__c || '-',
      subjectFirstLine: detail.Subject__c?.split(/\r?\n/)[0] ?? ''
    }));
  }

  // 入力ダイアログで編集中の履歴詳細の一覧での位置(新規作成・複製、一覧にない場合は -1)
  get detailDialogIndex() {
    const detailId = this.detailDialog?.detail?.id;
    return detailId ? this.details.findIndex((detail) => detail.Id === detailId) : -1;
  }

  // 前へ・次へ(一覧の並び順で前後の履歴詳細があるか)
  get hasPreviousDetail() {
    return this.detailDialogIndex > 0;
  }

  get hasNextDetail() {
    const index = this.detailDialogIndex;
    return index >= 0 && index < this.details.length - 1;
  }

  async fetchDetails() {
    this.details = await getDetails({ sessionKey: this.sessionKey });
    this.pageNumber = Math.min(this.pageNumber, this.totalPages);
    this.isAuthenticated = true;
  }

  // 履歴情報の各入力画面へ
  handleOpenMenu(event) {
    this.navigateTo(event.currentTarget.dataset.page);
  }

  // カード右上のボタン(モバイルは先頭のボタンと▼メニューで表示する。name は押したときに呼ぶ処理)
  get headerActions() {
    return [
      // モバイルでは履歴詳細作成を履歴詳細セクションの右上に表示するため、ここには出さない
      { name: 'handleCreateDetail', label: '履歴詳細作成', disabled: this.isLoading, mobileHidden: true },
      { name: 'handleExportResume', label: '履歴書出力', disabled: this.isLoading }
    ];
  }

  handleHeaderAction(event) {
    this[event.detail.name]();
  }

  // 履歴詳細の入力ダイアログを開く(新規作成)
  handleCreateDetail() {
    this.openDetailDialog('履歴詳細の新規作成', null, false);
  }

  handleEditDetail(event) {
    this.openDetailDialog('履歴詳細の編集', event.currentTarget.dataset.id, false);
  }

  // 複製元の内容を初期値にして新規作成する(保存するまで登録しない)
  handleCopyDetail(event) {
    this.openDetailDialog('履歴詳細の新規作成(複製)', event.currentTarget.dataset.id, true);
  }

  openDetailDialog(title, detailId, isCopy) {
    this.callApex(async () => {
      const detail = await getDetail({ sessionKey: this.sessionKey, detailId });
      this.detailDialog = { title, detail: isCopy ? { ...detail, id: null } : detail };
    });
  }

  // 保存したら一覧を再表示する。「保存して新規」の場合は、未入力の新規作成に入れ替えてダイアログを開いたままにする
  // (エラー時は入力内容を残し、ダイアログ内に表示する)
  async handleDetailDialogSave(event) {
    const { data, andNew } = event.detail;
    this.detailDialog = { ...this.detailDialog, errorMessage: '', noticeMessage: '' };
    this.isLoading = true;
    try {
      const message = await saveDetail({ sessionKey: this.sessionKey, data });
      await this.fetchDetails();
      if (andNew) {
        const { roleOptions, workRangeOptions } = this.detailDialog.detail;
        this.detailDialog = {
          title: '履歴詳細の新規作成',
          detail: { id: null, roleOptions, workRangeOptions },
          noticeMessage: `${message}続けて入力できます。`
        };
      } else {
        this.detailDialog = null;
      }
    } catch (error) {
      if (isSessionInvalidError(error)) {
        this.isNavigating = true;
        redirectToLogin(this);
        return;
      }
      this.detailDialog = { ...this.detailDialog, errorMessage: error?.body?.message || SYSTEM_ERROR_MESSAGE };
    } finally {
      this.isLoading = false;
    }
  }

  // 前へ・次へ(一覧の並び順で前後の履歴詳細を編集する。入力内容の破棄の確認はダイアログ側で行う)
  // 一覧のページも移動先の履歴詳細を含むページに合わせる。エラー時はダイアログ内に表示する
  async handleDetailDialogMove(event) {
    const index = this.detailDialogIndex;
    const targetIndex = index + event.detail.direction;
    if (index < 0 || targetIndex < 0 || targetIndex >= this.details.length) {
      return;
    }
    const detailId = this.details[targetIndex].Id;
    this.detailDialog = { ...this.detailDialog, errorMessage: '', noticeMessage: '' };
    this.isLoading = true;
    try {
      const detail = await getDetail({ sessionKey: this.sessionKey, detailId });
      this.detailDialog = { title: '履歴詳細の編集', detail };
      this.pageNumber = Math.floor(targetIndex / this.pageSize) + 1;
    } catch (error) {
      if (isSessionInvalidError(error)) {
        this.isNavigating = true;
        redirectToLogin(this);
        return;
      }
      this.detailDialog = { ...this.detailDialog, errorMessage: error?.body?.message || SYSTEM_ERROR_MESSAGE };
    } finally {
      this.isLoading = false;
    }
  }

  // キャンセルボタン・×ボタン・Escキー(入力内容の破棄の確認はダイアログ側で行う)
  handleDetailDialogClose() {
    this.detailDialog = null;
  }

  // 入力ダイアログに保存していない変更があるか
  isDetailDialogChanged() {
    return !!this.detailDialog && !!this.template.querySelector('c-resume-detail-dialog')?.isChanged();
  }

  // 削除確認ダイアログを開く
  handleDeleteDetail(event) {
    const detailId = event.currentTarget.dataset.id;
    this.dialog = {
      title: '履歴詳細を削除',
      messages: '履歴詳細を削除しますか？',
      confirmLabel: '削除',
      cancelLabel: 'キャンセル',
      onConfirm: () => this.removeDetail(detailId)
    };
  }

  // 履歴詳細を削除する(Apexの deleteDetail と区別するため別名にする)
  removeDetail(detailId) {
    this.callApex(async () => {
      await deleteDetail({ sessionKey: this.sessionKey, detailId });
      await this.fetchDetails();
      return '履歴詳細を削除しました。';
    });
  }

  // 履歴書出力(登録済みの履歴情報・履歴詳細で履歴書ファイル(Excel)を作成してダウンロードする)
  handleExportResume() {
    this.callApex(async () => {
      const data = await getExportData({ sessionKey: this.sessionKey });
      const content = await createResumeFile(this, data);
      const link = document.createElement('a');
      link.href = `data:${XLSX_CONTENT_TYPE};base64,${content}`;
      link.download = resumeFileName(data.contactInfo?.shimei);
      link.click();
    });
  }

  // 処理結果ダイアログを開く(OKボタンのみ)
  openResultDialog(message, isError) {
    this.dialog = { title: isError ? 'エラー' : '完了', messages: message, confirmLabel: 'OK', isError };
  }

  // ダイアログの確定ボタン(ダイアログを閉じてから確定時の処理を行う)
  handleDialogConfirm() {
    const onConfirm = this.dialog?.onConfirm;
    this.dialog = null;
    onConfirm?.();
  }

  // ダイアログのキャンセルボタン・×ボタン・Escキー
  handleDialogClose() {
    this.dialog = null;
  }

  // ページング(ページ番号・ページサイズ)の変更
  handlePageChange(event) {
    this.pageNumber = event.detail.pageNumber;
    this.pageSize = event.detail.pageSize;
  }

  // Apex呼び出し共通処理(ローディング表示・エラー処理・セッション切れ時のログイン画面遷移)
  // action が返したメッセージは、ボタン押下の結果としてダイアログで表示する。
  // エラーは、画面表示後(ボタン押下時)はダイアログ、初期表示時は画面上部に表示する
  async callApex(action) {
    this.errorMessage = '';
    this.isLoading = true;
    let message;
    let errorMessage;
    try {
      message = await action();
    } catch (error) {
      if (isSessionInvalidError(error)) {
        this.isNavigating = true;
        redirectToLogin(this);
        return;
      }
      errorMessage = error?.body?.message || SYSTEM_ERROR_MESSAGE;
    } finally {
      this.isLoading = false;
    }
    if (errorMessage) {
      if (this.isAuthenticated) {
        this.openResultDialog(errorMessage, true);
      } else {
        this.errorMessage = errorMessage;
      }
    } else if (message) {
      this.openResultDialog(message, false);
    }
  }

  navigateTo(name, state) {
    this[NavigationMixin.Navigate]({
      type: 'comm__namedPage',
      attributes: { name },
      state
    });
  }
}
