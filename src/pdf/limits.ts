/** Limits checked before and while a file is read, so that a huge PDF never freezes the panel. */
export const MAX_PDF_BYTES = 15 * 1024 * 1024;
export const MAX_PDF_PAGES = 500;

/** A page with fewer characters than this has no usable text: a scan, a drawing or a blank page. */
export const MIN_PAGE_CHARACTERS = 20;
