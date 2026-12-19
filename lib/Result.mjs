import {
  c,
  NativeHandle,
  assertDenseArray,
  checkHandle,
  checkStatus,
  checkValue,
  isNativePointer,
  readOwnedString,
  readOwnedStringArray,
  validateNonNegativeInt,
  validateUInt64,
} from './native.mjs';
import { DbVariant, toVariant } from './DbVariant.mjs';

export class ResultRow extends NativeHandle {
  constructor(otherOrHandle = null, _rawHandle = undefined) {
    if (_rawHandle !== undefined) {
      super(checkHandle(_rawHandle), c.result_row_destroy, 'ResultRow');
      return;
    }
    if (otherOrHandle instanceof ResultRow) {
      super(checkHandle(c.result_row_clone(otherOrHandle.handle)), c.result_row_destroy, 'ResultRow');
      return;
    }
    if (otherOrHandle === null || otherOrHandle === undefined) {
      super(checkHandle(c.result_row_create()), c.result_row_destroy, 'ResultRow');
      return;
    }
    if (isNativePointer(otherOrHandle)) {
      super(otherOrHandle, c.result_row_destroy, 'ResultRow');
      return;
    }
    throw new TypeError('ResultRow constructor expects a ResultRow instance or no arguments');
  }

  static fromHandle(handle) {
    return new ResultRow(null, checkHandle(handle));
  }

  clone() {
    return ResultRow.fromHandle(c.result_row_clone(this.handle));
  }

  assign(other) {
    const selfHandle = this.handle;
    if (!(other instanceof ResultRow)) {
      throw new TypeError('ResultRow.assign expects a ResultRow instance');
    }
    checkStatus(c.result_row_assign(selfHandle, other.handle));
    return this;
  }

  swap(other) {
    const selfHandle = this.handle;
    if (!(other instanceof ResultRow)) {
      throw new TypeError('ResultRow.swap expects a ResultRow instance');
    }
    checkStatus(c.result_row_swap(selfHandle, other.handle));
    return this;
  }

  clear() {
    c.result_row_clear(this.handle);
    checkValue();
    return this;
  }

  size() {
    return Number(checkValue(c.result_row_size(this.handle)));
  }

  empty() {
    return this.size() === 0;
  }

  insert(key, value) {
    const selfHandle = this.handle;
    const v = toVariant(value);
    try {
      checkStatus(c.result_row_insert(selfHandle, key, v.handle));
    } finally {
      if (!(value instanceof DbVariant)) v.destroy();
    }
    return this;
  }

  value(keyOrIndex, fallback = null) {
    const selfHandle = this.handle;
    if (typeof keyOrIndex === 'number' || typeof keyOrIndex === 'bigint') {
      return this.valueByIndex(keyOrIndex);
    }
    const fb = fallback !== null && fallback !== undefined ? toVariant(fallback) : null;
    try {
      const h = c.result_row_value_by_name(selfHandle, keyOrIndex, fb ? fb.handle : null);
      return DbVariant.fromHandle(h);
    } finally {
      if (fb && !(fallback instanceof DbVariant)) fb.destroy();
    }
  }

  valueByIndex(columnIndex) {
    const selfHandle = this.handle;
    const idx = validateNonNegativeInt(columnIndex, 'columnIndex', { allowBigInt: true });
    return DbVariant.fromHandle(c.result_row_value_by_index(selfHandle, idx));
  }

  at(columnIndex) {
    return this.valueByIndex(columnIndex);
  }

  toString() {
    return readOwnedString(checkHandle(c.result_row_to_string(this.handle)));
  }

  toIndentedString() {
    return readOwnedString(checkHandle(c.result_row_to_indented_string(this.handle)));
  }
}

export class Result extends NativeHandle {
  constructor(arg1 = null, arg2 = undefined, _rawHandle = undefined) {
    if (_rawHandle !== undefined) {
      super(checkHandle(_rawHandle), c.result_destroy, 'Result');
      return;
    }
    if (arg1 instanceof Result) {
      super(checkHandle(c.result_clone(arg1.handle)), c.result_destroy, 'Result');
      return;
    }
    if (Array.isArray(arg1)) {
      super(checkHandle(c.result_create()), c.result_destroy, 'Result');
      try {
        for (const row of arg1) {
          this.pushRow(row);
        }
      } catch (err) {
        this.destroy();
        throw err;
      }
      return;
    }
    if (typeof arg1 === 'number') {
      super(checkHandle(c.result_create()), c.result_destroy, 'Result');
      try {
        this.resize(arg1, arg2);
      } catch (err) {
        this.destroy();
        throw err;
      }
      return;
    }
    if (arg1 === null || arg1 === undefined) {
      super(checkHandle(c.result_create()), c.result_destroy, 'Result');
      return;
    }
    if (isNativePointer(arg1)) {
      super(arg1, c.result_destroy, 'Result');
      return;
    }
    throw new TypeError('Result constructor expects a Result, ResultRow array, count, or no arguments');
  }

  static fromHandle(handle) {
    return new Result(null, undefined, checkHandle(handle));
  }

  clone() {
    return Result.fromHandle(c.result_clone(this.handle));
  }

  assign(otherOrRowsOrCount, fillRow = undefined) {
    const selfHandle = this.handle;
    if (otherOrRowsOrCount instanceof Result) {
      checkStatus(c.result_assign(selfHandle, otherOrRowsOrCount.handle));
      return this;
    }
    if (typeof otherOrRowsOrCount === 'number' && fillRow instanceof ResultRow) {
      checkStatus(c.result_assign_fill(selfHandle, otherOrRowsOrCount, fillRow.handle));
      return this;
    }
    if (Array.isArray(otherOrRowsOrCount)) {
      for (const row of otherOrRowsOrCount) {
        if (!(row instanceof ResultRow)) {
          throw new TypeError('Result.assign expects an array of ResultRow instances');
        }
        void row.handle;
      }
      this.clear();
      for (const row of otherOrRowsOrCount) {
        this.pushRow(row);
      }
      return this;
    }
    throw new TypeError('Invalid arguments to Result.assign');
  }

  swap(other) {
    const selfHandle = this.handle;
    if (!(other instanceof Result)) {
      throw new TypeError('Result.swap expects a Result instance');
    }
    checkStatus(c.result_swap(selfHandle, other.handle));
    return this;
  }

  queryState() {
    return checkValue(c.result_query_state(this.handle));
  }

  setQueryState(state) {
    checkStatus(c.result_set_query_state(this.handle, state));
    return this;
  }

  hasError() {
    return checkValue(c.result_has_error(this.handle));
  }

  errorMessage() {
    return readOwnedString(checkHandle(c.result_error_message(this.handle)));
  }

  setError(message) {
    checkStatus(c.result_set_error(this.handle, message));
    return this;
  }

  affectedRows() {
    return Number(checkValue(c.result_affected_rows(this.handle)));
  }

  setAffectedRows(count) {
    const selfHandle = this.handle;
    const n = validateNonNegativeInt(count, 'count');
    checkStatus(c.result_set_affected_rows(selfHandle, n));
    return this;
  }

  insertId() {
    return BigInt(checkValue(c.result_insert_id(this.handle)));
  }

  setInsertId(insertId) {
    const selfHandle = this.handle;
    const id = validateUInt64(insertId, 'insertId');
    checkStatus(c.result_set_insert_id(selfHandle, id));
    return this;
  }

  columnsSize() {
    return Number(checkValue(c.result_columns_size(this.handle)));
  }

  columnName(index) {
    const selfHandle = this.handle;
    const idx = validateNonNegativeInt(index, 'index');
    if (idx >= this.columnsSize()) {
      return '';
    }
    return readOwnedString(checkHandle(c.result_column_name(selfHandle, idx))) ?? '';
  }

  columnNames() {
    const outCount = [0];
    const ptr = c.result_column_names(this.handle, outCount);
    return readOwnedStringArray(ptr, Number(outCount[0]));
  }

  setColumnNames(names) {
    const selfHandle = this.handle;
    assertDenseArray(names, 'names');
    for (const name of names) {
      if (typeof name !== 'string') {
        throw new TypeError('Column names must be strings');
      }
    }
    checkStatus(c.result_set_column_names(selfHandle, names, names.length));
    return this;
  }

  rowCount() {
    return Number(checkValue(c.result_row_count(this.handle)));
  }

  size() {
    return this.rowCount();
  }

  empty() {
    return this.rowCount() === 0;
  }

  rowAt(index) {
    const selfHandle = this.handle;
    const idx = validateNonNegativeInt(index, 'index');
    return ResultRow.fromHandle(c.result_row_at(selfHandle, idx));
  }

  at(index) {
    return this.rowAt(index);
  }

  value(index) {
    const selfHandle = this.handle;
    const idx = validateNonNegativeInt(index, 'index', { allowBigInt: true });
    return ResultRow.fromHandle(c.result_value_at(selfHandle, idx));
  }

  setRowAt(index, row) {
    const selfHandle = this.handle;
    const idx = validateNonNegativeInt(index, 'index');
    if (!(row instanceof ResultRow)) {
      throw new TypeError('Result.setRowAt expects a ResultRow instance');
    }
    checkStatus(c.result_set_row_at(selfHandle, idx, row.handle));
    return this;
  }

  pushRow(row) {
    const selfHandle = this.handle;
    if (!(row instanceof ResultRow)) {
      throw new TypeError('Result.pushRow expects a ResultRow instance');
    }
    checkStatus(c.result_push_row(selfHandle, row.handle));
    return this;
  }

  push_back(row) {
    return this.pushRow(row);
  }

  insert(index, rowOrRows) {
    const selfHandle = this.handle;
    let pos = validateNonNegativeInt(index, 'index');
    if (Array.isArray(rowOrRows)) {
      assertDenseArray(rowOrRows, 'rows');
      if (pos > this.rowCount()) {
        throw new RangeError('Row insert index out of range');
      }
      for (const row of rowOrRows) {
        if (!(row instanceof ResultRow)) {
          throw new TypeError('Result.insert expects ResultRow instances');
        }
        void row.handle;
      }
      for (const row of rowOrRows) {
        checkStatus(c.result_insert_row(selfHandle, pos++, row.handle));
      }
      return this;
    }
    if (!(rowOrRows instanceof ResultRow)) {
      throw new TypeError('Result.insert expects a ResultRow instance or array of ResultRow');
    }
    checkStatus(c.result_insert_row(selfHandle, pos, rowOrRows.handle));
    return this;
  }

  clear() {
    c.result_clear(this.handle);
    checkValue();
    return this;
  }

  resize(count, fillRow = undefined) {
    const selfHandle = this.handle;
    const n = validateNonNegativeInt(count, 'count');
    if (fillRow !== undefined && fillRow !== null) {
      if (!(fillRow instanceof ResultRow)) {
        throw new TypeError('Result.resize fillRow must be a ResultRow instance');
      }
      checkStatus(c.result_resize_with(selfHandle, n, fillRow.handle));
    } else {
      checkStatus(c.result_resize(selfHandle, n));
    }
    return this;
  }

  *[Symbol.iterator]() {
    const n = this.rowCount();
    for (let i = 0; i < n; i++) {
      yield this.rowAt(i);
    }
  }

  toString() {
    return readOwnedString(checkHandle(c.result_to_string(this.handle)));
  }

  toIndentedString() {
    return readOwnedString(checkHandle(c.result_to_indented_string(this.handle)));
  }
}
