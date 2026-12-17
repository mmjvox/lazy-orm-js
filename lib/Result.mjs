import {
  c,
  NativeHandle,
  checkHandle,
  checkStatus,
  readOwnedString,
  readOwnedStringArray,
} from './native.mjs';
import { DbVariant, toVariant } from './DbVariant.mjs';

export class ResultRow extends NativeHandle {
  constructor(_rawHandle = null) {
    super(
      _rawHandle ? checkHandle(_rawHandle) : checkHandle(c.result_row_create()),
      c.result_row_destroy,
      'ResultRow'
    );
  }

  static fromHandle(handle) {
    return new ResultRow(checkHandle(handle));
  }

  clone() {
    return ResultRow.fromHandle(c.result_row_clone(this.handle));
  }

  size() {
    return Number(c.result_row_size(this.handle));
  }

  insert(key, value) {
    const v = toVariant(value);
    try {
      checkStatus(c.result_row_insert(this.handle, key, v.handle));
    } finally {
      if (!(value instanceof DbVariant)) v.destroy();
    }
    return this;
  }

  value(key, fallback = null) {
    const fb = fallback !== null && fallback !== undefined ? toVariant(fallback) : null;
    try {
      const h = c.result_row_value_by_name(this.handle, key, fb ? fb.handle : null);
      return DbVariant.fromHandle(h);
    } finally {
      if (fb && !(fallback instanceof DbVariant)) fb.destroy();
    }
  }

  valueByIndex(columnIndex) {
    return DbVariant.fromHandle(c.result_row_value_by_index(this.handle, BigInt(columnIndex)));
  }

  toString() {
    return readOwnedString(c.result_row_to_string(this.handle));
  }

  toIndentedString() {
    return readOwnedString(c.result_row_to_indented_string(this.handle));
  }
}

export class Result extends NativeHandle {
  constructor(_rawHandle = null) {
    super(
      _rawHandle ? checkHandle(_rawHandle) : checkHandle(c.result_create()),
      c.result_destroy,
      'Result'
    );
  }

  static fromHandle(handle) {
    return new Result(checkHandle(handle));
  }

  clone() {
    return Result.fromHandle(c.result_clone(this.handle));
  }

  queryState() {
    return c.result_query_state(this.handle);
  }

  setQueryState(state) {
    checkStatus(c.result_set_query_state(this.handle, state));
    return this;
  }

  hasError() {
    return c.result_has_error(this.handle);
  }

  errorMessage() {
    return readOwnedString(c.result_error_message(this.handle));
  }

  setError(message) {
    checkStatus(c.result_set_error(this.handle, message));
    return this;
  }

  affectedRows() {
    return Number(c.result_affected_rows(this.handle));
  }

  setAffectedRows(count) {
    checkStatus(c.result_set_affected_rows(this.handle, count));
    return this;
  }

  insertId() {
    return BigInt(c.result_insert_id(this.handle));
  }

  setInsertId(insertId) {
    checkStatus(c.result_set_insert_id(this.handle, BigInt(insertId)));
    return this;
  }

  columnsSize() {
    return Number(c.result_columns_size(this.handle));
  }

  columnName(index) {
    return readOwnedString(c.result_column_name(this.handle, index));
  }

  columnNames() {
    const outCount = [0];
    const ptr = c.result_column_names(this.handle, outCount);
    return readOwnedStringArray(ptr, Number(outCount[0]));
  }

  setColumnNames(names) {
    checkStatus(c.result_set_column_names(this.handle, names, names.length));
    return this;
  }

  rowCount() {
    return Number(c.result_row_count(this.handle));
  }

  rowAt(index) {
    return ResultRow.fromHandle(c.result_row_at(this.handle, index));
  }

  setRowAt(index, row) {
    checkStatus(c.result_set_row_at(this.handle, index, row.handle));
    return this;
  }

  pushRow(row) {
    checkStatus(c.result_push_row(this.handle, row.handle));
    return this;
  }

  clear() {
    c.result_clear(this.handle);
    return this;
  }

  resize(count) {
    checkStatus(c.result_resize(this.handle, count));
    return this;
  }

  toString() {
    return readOwnedString(c.result_to_string(this.handle));
  }

  toIndentedString() {
    return readOwnedString(c.result_to_indented_string(this.handle));
  }
}
