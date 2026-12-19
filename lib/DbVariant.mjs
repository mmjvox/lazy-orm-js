import koffi from 'koffi';
import {
  c,
  Filters,
  NativeHandle,
  VariantKind,
  assertDenseArray,
  checkHandle,
  checkStatus,
  checkValue,
  readOwnedString,
  readOwnedStringN,
  validateInt32,
  validateInt64,
  validateNonNegativeInt,
  validateNumber,
  validateUInt32,
  validateUInt64,
} from './native.mjs';

const INT32_MIN = -2147483648;
const INT32_MAX = 2147483647;
const UINT32_MAX = 4294967295;
const INT64_MIN = -(2n ** 63n);
const INT64_MAX = 2n ** 63n - 1n;
const UINT64_MAX = 2n ** 64n - 1n;

export class TypedRowKey {
  constructor(kind, value) {
    this.kind = kind;
    this.value = value;
    Object.freeze(this);
  }

  toVariant() {
    switch (this.kind) {
      case VariantKind.NULL:
        return new DbVariant(null);
      case VariantKind.BOOL:
        if (typeof this.value !== 'boolean') {
          throw new TypeError('TypedRowKey(BOOL) expects a boolean value');
        }
        return new DbVariant(this.value);
      case VariantKind.INT:
        if (
          typeof this.value === 'number' &&
          Number.isInteger(this.value) &&
          this.value >= INT32_MIN &&
          this.value <= INT32_MAX
        ) {
          return DbVariant.fromInt32(this.value);
        }
        return DbVariant.fromInt64(this.value);
      case VariantKind.UINT:
        if (
          typeof this.value === 'number' &&
          Number.isInteger(this.value) &&
          this.value >= 0 &&
          this.value <= UINT32_MAX
        ) {
          return DbVariant.fromUInt32(this.value);
        }
        return DbVariant.fromUInt64(this.value);
      case VariantKind.DOUBLE:
        return DbVariant.fromDouble(this.value);
      case VariantKind.STRING:
        return DbVariant.fromString(this.value);
      case VariantKind.BLOB:
        return DbVariant.fromBlob(this.value);
      case VariantKind.LIST:
        if (!Array.isArray(this.value)) {
          throw new TypeError('TypedRowKey(LIST) expects an array value');
        }
        return new DbVariant(this.value);
      default:
        throw new TypeError(`Unsupported VariantKind for TypedRowKey: ${this.kind}`);
    }
  }
}

function isPlainObject(obj) {
  if (!obj || typeof obj !== 'object') return false;
  const proto = Object.getPrototypeOf(obj);
  return proto === Object.prototype || proto === null;
}

export class DbVariant extends NativeHandle {
  constructor(value = undefined, _rawHandle = undefined) {
    if (_rawHandle !== undefined) {
      super(checkHandle(_rawHandle), c.variant_destroy, 'DbVariant');
      return;
    }
    const handle = DbVariant._createHandleFromJS(value);
    super(handle, c.variant_destroy, 'DbVariant');
  }

  static _createHandleFromJS(value) {
    if (value === undefined || value === null) {
      return checkHandle(c.variant_create_null());
    }
    if (value instanceof DbVariant) {
      return checkHandle(c.variant_clone(value.handle));
    }
    if (value instanceof TypedRowKey) {
      const v = value.toVariant();
      try {
        return checkHandle(c.variant_clone(v.handle));
      } finally {
        v.destroy();
      }
    }
    if (value instanceof DbList) {
      return checkHandle(c.list_to_variant(value.handle));
    }
    if (typeof value === 'boolean') {
      return checkHandle(c.variant_create_bool(value));
    }
    if (typeof value === 'bigint') {
      if (value >= 0n && value <= UINT64_MAX) {
        if (value <= INT64_MAX) {
          return checkHandle(c.variant_create_i64(value));
        }
        return checkHandle(c.variant_create_u64(value));
      }
      if (value >= INT64_MIN && value < 0n) {
        return checkHandle(c.variant_create_i64(value));
      }
      throw new RangeError(`BigInt value ${value} out of 64-bit integer range`);
    }
    if (typeof value === 'number') {
      if (Number.isInteger(value)) {
        if (value >= INT32_MIN && value <= INT32_MAX) {
          return checkHandle(c.variant_create_i32(value));
        }
        if (Number.isSafeInteger(value)) {
          return checkHandle(c.variant_create_i64(BigInt(value)));
        }
      }
      return checkHandle(c.variant_create_double(value));
    }
    if (typeof value === 'string') {
      const buf = Buffer.from(value, 'utf8');
      return checkHandle(c.variant_create_string_n(buf, buf.length));
    }
    if (value instanceof Uint8Array) {
      return checkHandle(c.variant_create_blob(value, value.length));
    }
    if (Array.isArray(value)) {
      return withTempVariants(value, (ptrs) =>
        checkHandle(c.variant_create_list(ptrs, ptrs.length))
      );
    }
    throw new TypeError(`Unsupported value type for DbVariant: ${typeof value}`);
  }

  static fromHandle(handle) {
    return new DbVariant(undefined, checkHandle(handle));
  }

  static fromInt32(value) {
    return DbVariant.fromHandle(c.variant_create_i32(validateInt32(value, 'Int32')));
  }

  static fromUInt32(value) {
    return DbVariant.fromHandle(c.variant_create_u32(validateUInt32(value, 'UInt32')));
  }

  static fromInt64(value) {
    return DbVariant.fromHandle(c.variant_create_i64(validateInt64(value, 'Int64')));
  }

  static fromUInt64(value) {
    return DbVariant.fromHandle(c.variant_create_u64(validateUInt64(value, 'UInt64')));
  }

  static fromFloat(value) {
    return DbVariant.fromHandle(c.variant_create_float(validateNumber(value, 'Float')));
  }

  static fromDouble(value) {
    return DbVariant.fromHandle(c.variant_create_double(validateNumber(value, 'Double')));
  }

  static fromString(value) {
    if (typeof value !== 'string') {
      throw new TypeError('DbVariant.fromString expects a string');
    }
    const buf = Buffer.from(value, 'utf8');
    return DbVariant.fromHandle(c.variant_create_string_n(buf, buf.length));
  }

  static fromBlob(data) {
    let bytes;
    if (data instanceof Uint8Array) {
      bytes = data;
    } else if (data instanceof ArrayBuffer) {
      bytes = new Uint8Array(data);
    } else {
      throw new TypeError('DbVariant.fromBlob expects a Uint8Array, Buffer, or ArrayBuffer');
    }
    return DbVariant.fromHandle(c.variant_create_blob(bytes, bytes.length));
  }

  static as(columnName, aliasName) {
    return readOwnedString(checkHandle(c.variant_as(columnName, aliasName)));
  }

  clone() {
    return DbVariant.fromHandle(c.variant_clone(this.handle));
  }

  // Mutation
  setNull() {
    checkStatus(c.variant_set_null(this.handle));
    return this;
  }

  set(value) {
    const selfHandle = this.handle;
    if (value === undefined || value === null) {
      return this.setNull();
    }
    if (value instanceof DbVariant) {
      checkStatus(c.variant_set_variant(selfHandle, value.handle));
      return this;
    }
    const tmp = new DbVariant(value);
    try {
      checkStatus(c.variant_set_variant(selfHandle, tmp.handle));
    } finally {
      tmp.destroy();
    }
    return this;
  }

  alterStringToBestMatch() {
    checkStatus(c.variant_alter_string_to_best_match(this.handle));
    return this;
  }

  alterStringToBestMatchType() {
    return this.alterStringToBestMatch();
  }

  alterStringToNumber() {
    checkStatus(c.variant_alter_string_to_number(this.handle));
    return this;
  }

  // Inspection
  kind() {
    return checkValue(c.variant_kind(this.handle));
  }

  typeName() {
    return readOwnedString(checkHandle(c.variant_type_name(this.handle)));
  }

  isNull() {
    return checkValue(c.variant_is_null(this.handle));
  }

  isMonostate() {
    return this.isNull();
  }

  isBlob() {
    return checkValue(c.variant_is_blob(this.handle));
  }

  isList() {
    return checkValue(c.variant_is_list(this.handle));
  }

  isNumeric() {
    return checkValue(c.variant_is_numeric(this.handle));
  }

  isEmpty() {
    return checkValue(c.variant_is_empty(this.handle));
  }

  empty() {
    return this.isEmpty();
  }

  isUpdate() {
    return checkValue(c.variant_is_update(this.handle));
  }

  length() {
    return Number(checkValue(c.variant_length(this.handle)));
  }

  // String conversions
  toString() {
    const outLen = [0];
    const ptr = checkHandle(c.variant_to_string_n(this.handle, outLen));
    return readOwnedStringN(ptr, outLen[0]);
  }

  toLowerString() {
    const outLen = [0];
    const ptr = checkHandle(c.variant_to_lower_string_n(this.handle, outLen));
    return readOwnedStringN(ptr, outLen[0]);
  }

  toUpperString() {
    const outLen = [0];
    const ptr = checkHandle(c.variant_to_upper_string_n(this.handle, outLen));
    return readOwnedStringN(ptr, outLen[0]);
  }

  trim() {
    const outLen = [0];
    const ptr = checkHandle(c.variant_trim_n(this.handle, outLen));
    return readOwnedStringN(ptr, outLen[0]);
  }

  setQuote() {
    const outLen = [0];
    const ptr = checkHandle(c.variant_set_quote_n(this.handle, outLen));
    return readOwnedStringN(ptr, outLen[0]);
  }

  setBacktick() {
    const outLen = [0];
    const ptr = checkHandle(c.variant_set_backtick_n(this.handle, outLen));
    return readOwnedStringN(ptr, outLen[0]);
  }

  setBackTick() {
    return this.setBacktick();
  }

  setDoubleQuote() {
    const outLen = [0];
    const ptr = checkHandle(c.variant_set_double_quote_n(this.handle, outLen));
    return readOwnedStringN(ptr, outLen[0]);
  }

  toCleanString() {
    const outLen = [0];
    const ptr = checkHandle(c.variant_to_clean_string_n(this.handle, outLen));
    return readOwnedStringN(ptr, outLen[0]);
  }

  // Typed conversions
  toBool() {
    return checkValue(c.variant_to_bool(this.handle));
  }

  toInt64() {
    return BigInt(checkValue(c.variant_to_i64(this.handle)));
  }

  toLongLong() {
    return this.toInt64();
  }

  toUInt64() {
    return BigInt(checkValue(c.variant_to_u64(this.handle)));
  }

  toULongLong() {
    return this.toUInt64();
  }

  toDouble() {
    return checkValue(c.variant_to_double(this.handle));
  }

  toLongDouble() {
    return this.toDouble();
  }

  getFiltersToStringMap() {
    void this.handle;
    return new Map([
      ['GROUPBY', Filters.GROUPBY],
      ['LIMIT', Filters.LIMIT],
      ['None', Filters.None],
      ['ORDERBY', Filters.ORDERBY],
      ['ORDERBY_ASC', Filters.ORDERBY_ASC],
      ['ORDERBY_DESC', Filters.ORDERBY_DESC],
    ]);
  }

  toBlob() {
    const outSize = [0];
    const ptr = checkHandle(c.variant_to_blob(this.handle, outSize));
    try {
      const size = Number(outSize[0]);
      if (size === 0) return new Uint8Array(0);
      return koffi.decode(ptr, 'uint8', size);
    } finally {
      c.bytes_free(ptr);
    }
  }

  listSize() {
    return Number(checkValue(c.variant_list_size(this.handle)));
  }

  listAt(index) {
    const selfHandle = this.handle;
    const idx = validateNonNegativeInt(index, 'index');
    return DbVariant.fromHandle(c.variant_list_at(selfHandle, idx));
  }

  toList() {
    const n = this.listSize();
    const out = [];
    try {
      for (let i = 0; i < n; i++) {
        out.push(this.listAt(i));
      }
      return out;
    } catch (err) {
      for (const item of out) item.destroy();
      throw err;
    }
  }

  toJS() {
    switch (this.kind()) {
      case VariantKind.NULL:
        return null;
      case VariantKind.BOOL:
        return this.toBool();
      case VariantKind.INT: {
        const v = this.toInt64();
        return v >= BigInt(Number.MIN_SAFE_INTEGER) && v <= BigInt(Number.MAX_SAFE_INTEGER)
          ? Number(v)
          : v;
      }
      case VariantKind.UINT: {
        const v = this.toUInt64();
        return v <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(v) : v;
      }
      case VariantKind.DOUBLE:
        return this.toDouble();
      case VariantKind.STRING:
        return this.toString();
      case VariantKind.BLOB:
        return this.toBlob();
      case VariantKind.LIST: {
        const items = this.toList();
        try {
          return items.map((item) => item.toJS());
        } finally {
          for (const item of items) item.destroy();
        }
      }
      default:
        return null;
    }
  }

  contains(substr) {
    const selfHandle = this.handle;
    if (typeof substr !== 'string') {
      throw new TypeError('DbVariant.contains expects a string');
    }
    if (!substr.includes('\0')) {
      return checkValue(c.variant_contains(selfHandle, substr));
    }
    const buf = Buffer.from(substr, 'utf8');
    return checkValue(c.variant_contains_n(selfHandle, buf, buf.length));
  }

  startsWith(prefix, caseSensitive = true) {
    const selfHandle = this.handle;
    if (typeof prefix !== 'string') {
      throw new TypeError('DbVariant.startsWith expects a string');
    }
    if (!prefix.includes('\0')) {
      return checkValue(c.variant_starts_with(selfHandle, prefix, Boolean(caseSensitive)));
    }
    const buf = Buffer.from(prefix, 'utf8');
    return checkValue(c.variant_starts_with_n(selfHandle, buf, buf.length, Boolean(caseSensitive)));
  }

  equals(other) {
    const selfHandle = this.handle;
    const otherVar = toVariant(other);
    try {
      return checkValue(c.variant_equals(selfHandle, otherVar.handle));
    } finally {
      if (!(other instanceof DbVariant)) {
        otherVar.destroy();
      }
    }
  }
}

export class DbList extends NativeHandle {
  constructor(items = null, _rawHandle = undefined) {
    if (_rawHandle !== undefined) {
      super(checkHandle(_rawHandle), c.list_destroy, 'DbList');
      return;
    }
    if (items === null || items === undefined) {
      super(checkHandle(c.list_create()), c.list_destroy, 'DbList');
      return;
    }
    if (items instanceof DbList) {
      const n = items.size();
      const clonedItems = [];
      let h = null;
      try {
        for (let i = 0; i < n; i++) {
          clonedItems.push(items.at(i));
        }
        const ptrs = clonedItems.map((v) => v.handle);
        h = checkHandle(c.list_create_from_array(ptrs, ptrs.length));
      } finally {
        for (const v of clonedItems) v.destroy();
      }
      super(h, c.list_destroy, 'DbList');
      return;
    }
    if (Array.isArray(items)) {
      const h = withTempVariants(items, (ptrs) =>
        checkHandle(c.list_create_from_array(ptrs, ptrs.length))
      );
      super(h, c.list_destroy, 'DbList');
      return;
    }
    throw new TypeError('DbList constructor expects an array, DbList, or null/undefined');
  }

  static fromHandle(handle) {
    return new DbList(null, checkHandle(handle));
  }

  clone() {
    const n = this.size();
    const items = [];
    try {
      for (let i = 0; i < n; i++) {
        items.push(this.at(i));
      }
      return new DbList(items);
    } finally {
      for (const item of items) item.destroy();
    }
  }

  set(items) {
    const selfHandle = this.handle;
    if (!Array.isArray(items)) {
      throw new TypeError('DbList.set expects an array');
    }
    withTempVariants(items, (ptrs) => {
      checkStatus(c.list_set(selfHandle, ptrs, ptrs.length));
    });
    return this;
  }

  setList(items) {
    return this.set(items);
  }

  empty() {
    return this.size() === 0;
  }

  append(item) {
    const selfHandle = this.handle;
    const v = toVariant(item);
    try {
      checkStatus(c.list_append(selfHandle, v.handle));
    } finally {
      if (!(item instanceof DbVariant)) {
        v.destroy();
      }
    }
    return this;
  }

  size() {
    return Number(checkValue(c.list_size(this.handle)));
  }

  at(index) {
    const selfHandle = this.handle;
    const idx = validateNonNegativeInt(index, 'index');
    return DbVariant.fromHandle(c.list_at(selfHandle, idx));
  }

  toVariant() {
    return DbVariant.fromHandle(c.list_to_variant(this.handle));
  }

  toArray() {
    const n = this.size();
    const out = new Array(n);
    for (let i = 0; i < n; i++) {
      const v = this.at(i);
      try {
        out[i] = v.toJS();
      } finally {
        v.destroy();
      }
    }
    return out;
  }

  *[Symbol.iterator]() {
    const n = this.size();
    for (let i = 0; i < n; i++) {
      yield this.at(i);
    }
  }
}

export function toVariant(value) {
  if (value instanceof DbVariant) return value;
  return new DbVariant(value);
}

export function withTempVariants(values, fn) {
  assertDenseArray(values, 'values');
  const temps = [];
  try {
    const ptrs = new Array(values.length);
    for (let i = 0; i < values.length; i++) {
      const val = values[i];
      if (val instanceof DbVariant) {
        ptrs[i] = val.handle;
      } else {
        const v = new DbVariant(val);
        temps.push(v);
        ptrs[i] = v.handle;
      }
    }
    return fn(ptrs);
  } finally {
    for (const t of temps) {
      t.destroy();
    }
  }
}

export function createNativeRow(obj) {
  if (!(obj instanceof Map) && !isPlainObject(obj)) {
    throw new TypeError('Row properties must be a plain object or Map');
  }
  const rowHandle = checkHandle(c.row_create());
  try {
    if (obj instanceof Map) {
      for (const [k, val] of obj.entries()) {
        withTempVariants([k, val], (ptrs) => {
          checkStatus(c.row_set_variant_key(rowHandle, ptrs[0], ptrs[1]));
        });
      }
    } else {
      for (const [k, val] of Object.entries(obj)) {
        if (k.includes('\0')) {
          withTempVariants([k, val], (ptrs) => {
            checkStatus(c.row_set_variant_key(rowHandle, ptrs[0], ptrs[1]));
          });
        } else {
          withTempVariants([val], (ptrs) => {
            checkStatus(c.row_set(rowHandle, k, ptrs[0]));
          });
        }
      }
    }
    return rowHandle;
  } catch (err) {
    c.row_destroy(rowHandle);
    throw err;
  }
}

export function readNativeRow(rowHandle, { asMap = false, preserveKeyTypes = false } = {}) {
  const n = Number(checkValue(c.row_size(rowHandle)));
  const rawEntries = new Array(n);
  let allStrings = true;
  let hasCollision = false;
  const seenKeys = new Set();

  for (let i = 0; i < n; i++) {
    const outKey = [null];
    const outVal = [null];
    checkStatus(c.row_entry_at(rowHandle, i, outKey, outVal));
    let kVar = null;
    let vVar = null;
    try {
      kVar = DbVariant.fromHandle(outKey[0]);
      outKey[0] = null;
      vVar = DbVariant.fromHandle(outVal[0]);
      outVal[0] = null;
      const kKind = kVar.kind();
      if (kKind !== VariantKind.STRING) {
        allStrings = false;
      }
      const kJS = kVar.toJS();
      if (seenKeys.has(kJS)) {
        hasCollision = true;
      } else {
        seenKeys.add(kJS);
      }
      rawEntries[i] = [kKind, kJS, vVar.toJS()];
    } finally {
      if (kVar) kVar.destroy();
      else if (outKey[0]) c.variant_destroy(outKey[0]);
      if (vVar) vVar.destroy();
      else if (outVal[0]) c.variant_destroy(outVal[0]);
    }
  }

  if (preserveKeyTypes || hasCollision) {
    const map = new Map();
    for (const [kKind, kJS, vJS] of rawEntries) {
      map.set(new TypedRowKey(kKind, kJS), vJS);
    }
    return map;
  }

  if (asMap || !allStrings) {
    const map = new Map();
    for (const [, kJS, vJS] of rawEntries) {
      map.set(kJS, vJS);
    }
    return map;
  }

  const obj = {};
  for (const [, kJS, vJS] of rawEntries) {
    Object.defineProperty(obj, kJS, {
      value: vJS,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return obj;
}

export function createNativeBatch(rows) {
  assertDenseArray(rows, 'Batch rows');
  const batchHandle = checkHandle(c.batch_create());
  try {
    for (const rowObj of rows) {
      const rowHandle = createNativeRow(rowObj);
      try {
        checkStatus(c.batch_append_row(batchHandle, rowHandle));
      } finally {
        c.row_destroy(rowHandle);
      }
    }
    return batchHandle;
  } catch (err) {
    c.batch_destroy(batchHandle);
    throw err;
  }
}

export function readNativeBatch(batchHandle, options = {}) {
  const n = Number(checkValue(c.batch_size(batchHandle)));
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const rowHandle = checkHandle(c.batch_row_at(batchHandle, i));
    try {
      out[i] = readNativeRow(rowHandle, options);
    } finally {
      c.row_destroy(rowHandle);
    }
  }
  return out;
}
