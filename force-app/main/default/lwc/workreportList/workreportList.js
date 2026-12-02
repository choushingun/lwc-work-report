import { LightningElement } from 'lwc';
import { NavigationMixin } from 'lightning/navigation';
import getReports from '@salesforce/apex/WorkreportListController.getReports';
import clockInOut from '@salesforce/apex/WorkreportListController.clockInOut';
import deleteReport from '@salesforce/apex/WorkreportListController.deleteReport';
import { getSessionKey, isSessionInvalidError, redirectToLogin } from 'c/auth';

const SYSTEM_ERROR_MESSAGE = '処理に失敗しました。時間をおいて再度お試しください。';
const MONTH_REPORT_PAGE = 'workreport_view__c';
const CREATE_WORK_PAGE = 'workreport_input__c';
const READONLY_STATUSES = ['申請中', '承認済'];
const DEFAULT_PAGE_SIZE = 10;

export default class WorkreportList extends NavigationMixin(LightningElement) {
  reports = [];
  pageNumber = 1;
  pageSize = DEFAULT_PAGE_SIZE;
  isLoading = false;
  // ログイン確認済み(確認できるまで画面を表示しない)
  isAuthenticated = false;
  errorMessage = '';
  // 日時はSalesforce標準画面と同じ24時間表記(例：2026/11/09 0:15)にする
  hour12 = false;
  // 削除確認中の勤務表Id(設定中は確認ダイアログを表示する)
  // 表示中のダイアログ(共通ダイアログで表示する。null は非表示)
  // { title, messages, confirmLabel, cancelLabel, isError, onConfirm(確定時の処理) }
  dialog = null;

  connectedCallback() {
    if (!getSessionKey()) {
      redirectToLogin(this);
      return;
    }
    this.loadReports();
  }

  get sessionKey() {
    return getSessionKey();
  }

  get hasReports() {
    return this.reports.length > 0;
  }

  get showPageError() {
    return !this.isAuthenticated && this.errorMessage;
  }

  get totalPages() {
    return Math.max(1, Math.ceil(this.reports.length / this.pageSize));
  }

  get displayReports() {
    const start = (this.pageNumber - 1) * this.pageSize;
    // 番号は一覧全体での通し番号
    return this.reports
      .slice(start, start + this.pageSize)
      .map((report, index) => ({ ...report, no: start + index + 1 }));
  }

  loadReports() {
    this.callApex(() => this.fetchReports());
  }

  async fetchReports() {
    const { reports: records, readonlyIds } = await getReports({ sessionKey: this.sessionKey });
    this.reports = records.map((r) => ({
      ...r,
      workDaysLabel: `${r.WorkDays__c ?? 0}/${r.StandardWorkDays__c ?? 0}`,
      overtimeClass: r.Overtime__c < 0 ? 'text-red' : '',
      // 編集は勤務表画面の「情報編集」と同じ条件(状況または年月による)で押せなくする
      editDisabled: readonlyIds.includes(r.Id),
      // 申請中・承認済は削除できない
      deleteDisabled: READONLY_STATUSES.includes(r.Status__c)
    }));
    this.pageNumber = Math.min(this.pageNumber, this.totalPages);
    this.isAuthenticated = true;
  }

  // カード右上のボタン(モバイルは先頭のボタンと▼メニューで表示する。name は押したときに呼ぶ処理)
  get headerActions() {
    return [
      // モバイルでは先頭の新規勤務表をボタンで表示し、打刻するは▼メニューに入れる
      { name: 'handleCreateReport', label: '新規勤務表', disabled: this.isLoading },
      { name: 'handleClockInOut', label: '打刻する', disabled: this.isLoading }
    ];
  }

  handleHeaderAction(event) {
    this[event.detail.name]();
  }

  handleClockInOut() {
    this.callApex(async () => {
      const message = await clockInOut({ sessionKey: this.sessionKey });
      await this.fetchReports();
      return message;
    });
  }

  handleCreateReport() {
    this.navigateTo(CREATE_WORK_PAGE);
  }

  // 勤務表名のリンク：勤務表(参照画面)を開く
  handleViewReport(event) {
    event.preventDefault();
    this.navigateTo(MONTH_REPORT_PAGE, { id: event.currentTarget.dataset.id });
  }

  // 編集ボタン：勤務表作成画面を編集モードで開く(勤務表画面の「情報編集」と同じ)
  handleEditReport(event) {
    this.navigateTo(CREATE_WORK_PAGE, { id: event.currentTarget.dataset.id, edit: '1', from: 'list' });
  }

  handleCopyReport(event) {
    this.navigateTo(CREATE_WORK_PAGE, { id: event.currentTarget.dataset.id });
  }

  // 削除確認ダイアログを開く
  handleDeleteReport(event) {
    const reportId = event.currentTarget.dataset.id;
    this.dialog = {
      title: '勤務表を削除',
      messages: ['この勤務表を削除しますか？', '勤務実績もすべて削除されます。'],
      confirmLabel: '削除',
      cancelLabel: 'キャンセル',
      onConfirm: () => this.removeReport(reportId)
    };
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

  // 勤務表を削除する(Apexの deleteReport と区別するため別名にする)
  removeReport(reportId) {
    this.callApex(async () => {
      await deleteReport({ sessionKey: this.sessionKey, reportId });
      await this.fetchReports();
    });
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
