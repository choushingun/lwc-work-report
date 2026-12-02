import { LightningElement, api } from 'lwc';

// ページサイズの選択肢(最小のサイズ以下の件数では1ページに収まるため、ページングを表示しない)
const PAGE_SIZES = [10, 15, 25, 50];
const MIN_PAGE_SIZE = PAGE_SIZES[0];
const PAGE_SIZE_OPTIONS = PAGE_SIZES.map((size) => ({ label: `${size} ページ毎`, value: `${size}` }));
// モバイル(幅 48em 未満。CSSと同じ)は表示しきれないため、ページサイズを最小のサイズに固定し、選択リストを表示しない
const MOBILE_QUERY = '(max-width: 47.9375em)';

/**
 * 一覧画面の共通ページング
 * 表示範囲(例：11-20/70)・ページサイズ選択・前へ/次へを表示する。
 * モバイルはページサイズを10件に固定し、選択リストを表示しない。
 * ページ番号・ページサイズは親が保持し、変更時は change イベント(detail: { pageNumber, pageSize })で通知する。
 */
export default class Paging extends LightningElement {
  // 全件数
  @api totalCount = 0;
  // 現在のページ番号(1始まり)
  @api pageNumber = 1;
  // 1ページの件数
  @api pageSize = MIN_PAGE_SIZE;
  @api disabled = false;
  mediaQuery;

  connectedCallback() {
    this.mediaQuery = window.matchMedia(MOBILE_QUERY);
    this.handleMediaChange = this.handleMediaChange.bind(this);
    this.mediaQuery.addEventListener('change', this.handleMediaChange);
    this.handleMediaChange();
  }

  disconnectedCallback() {
    this.mediaQuery?.removeEventListener('change', this.handleMediaChange);
  }

  // モバイルでページサイズが最小のサイズでない場合は、表示中の先頭の行を含むページに切り替える
  handleMediaChange() {
    const size = Number(this.pageSize);
    if (!this.mediaQuery.matches || size === MIN_PAGE_SIZE) {
      return;
    }
    const firstIndex = (this.pageNumber - 1) * size;
    this.notify(Math.floor(firstIndex / MIN_PAGE_SIZE) + 1, MIN_PAGE_SIZE);
  }

  get totalPages() {
    return Math.max(1, Math.ceil(this.totalCount / this.pageSize));
  }

  // 最小のページサイズを超える件数がある場合のみ表示する
  get showPaging() {
    return this.totalCount > MIN_PAGE_SIZE;
  }

  get rangeLabel() {
    const start = (this.pageNumber - 1) * this.pageSize + 1;
    const end = Math.min(this.pageNumber * this.pageSize, this.totalCount);
    return `${start}-${end}/${this.totalCount}`;
  }

  // 選択リストの選択肢(現在のページサイズを選択状態にする)
  get pageSizeOptions() {
    return PAGE_SIZE_OPTIONS.map((option) => ({ ...option, selected: option.value === `${this.pageSize}` }));
  }

  get hasPaging() {
    return this.totalPages > 1;
  }

  get isFirstPage() {
    return this.disabled || this.pageNumber <= 1;
  }

  get isLastPage() {
    return this.disabled || this.pageNumber >= this.totalPages;
  }

  // ページサイズを変えたら1ページ目に戻す
  handlePageSizeChange(event) {
    this.notify(1, Number(event.target.value));
  }

  handlePrevious() {
    this.notify(Math.max(1, this.pageNumber - 1), this.pageSize);
  }

  handleNext() {
    this.notify(Math.min(this.totalPages, this.pageNumber + 1), this.pageSize);
  }

  notify(pageNumber, pageSize) {
    this.dispatchEvent(new CustomEvent('change', { detail: { pageNumber, pageSize } }));
  }
}
