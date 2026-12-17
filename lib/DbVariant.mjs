import koffi from 'koffi';
import {
  c,
  Filters,
  NativeHandle,
  VariantKind,
  checkHandle,
  checkStatus,
  readOwnedString,
} from './native.mjs';

const INT32_MIN = -2147483648;
const INT32_MAX = 2147483647;
const INT64_MIN = -(2n ** 63n);
const INT64_MAX = 2n ** 63n - 1n;
const UINT64_MAX = 2n ** 64n - 1n;

export class DbVariant extends NativeHandle {
  constructor(value = undefined, _rawHandle = null) {
    if (_rawHandle) {
      super(_rawHandle, c.variant_destroy, 'DbVariant');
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
      const tempVariants = value.map((item) => toVariant(item));
      try {
        const ptrs = tempVariants.map((v) => v.handle);
        return checkHandle(c.variant_create_list(ptrs, ptrs.length));
      } finally {
        for (let i = 0; i < tempVariants.length; i++) {
          if (!(value[i] instanceof DbVariant)) {
            tempVariants[i].destroy();
          }
        }
      }
    }
    throw new TypeError(`Unsupported value type for DbVariant: ${typeof value}`);
  }

  static fromHandle(handle) {
    return new DbVariant(undefined, checkHandle(handle));
  }

  static fromInt32(value) {
    return DbVariant.fromHandle(c.variant_create_i32(Number(value)));
  }

  static fromUInt32(value) {
    return DbVariant.fromHandle(c.variant_create_u32(Number(value)));
  }

  static fromInt64(value) {
    return DbVariant.fromHandle(c.variant_create_i64(BigInt(value)));
  }

  static fromUInt64(value) {
    return DbVariant.fromHandle(c.variant_create_u64(BigInt(value)));
  }

  static fromFloat(value) {
    return DbVariant.fromHandle(c.variant_create_float(Number(value)));
  }

  static fromDouble(value) {
    return DbVariant.fromHandle(c.variant_create_double(Number(value)));
  }

  static fromString(value) {
    const buf = Buffer.from(String(value), 'utf8');
    return DbVariant.fromHandle(c.variant_create_string_n(buf, buf.length));
  }

  static fromBlob(data) {
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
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
    if (value === undefined || value === null) {
      return this.setNull();
    }
    if (value instanceof DbVariant) {
      checkStatus(c.variant_set_variant(this.handle, value.handle));
      return this;
    }
    const tmp = new DbVariant(value);
    try {
      checkStatus(c.variant_set_variant(this.handle, tmp.handle));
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
    return c.variant_kind(this.handle);
  }

  typeName() {
    return readOwnedString(c.variant_type_name(this.handle));
  }

  isNull() {
    return c.variant_is_null(this.handle);
  }

  isMonostate() {
    return this.isNull();
  }

  isBlob() {
    return c.variant_is_blob(this.handle);
  }

  isList() {
    return c.variant_is_list(this.handle);
  }

  isNumeric() {
    return c.variant_is_numeric(this.handle);
  }

  isEmpty() {
    return c.variant_is_empty(this.handle);
  }

  empty() {
    return this.isEmpty();
  }

  isUpdate() {
    return c.variant_is_update(this.handle);
  }

  length() {
    return Number(c.variant_length(this.handle));
  }

  // String conversions
  toString() {
    const outLen = [0];
    const ptr = checkHandle(c.variant_to_string_n(this.handle, outLen));
    try {
      const len = Number(outLen[0]);
      if (len === 0) return '';
      const bytes = koffi.decode(ptr, 'uint8', len);
      return Buffer.from(bytes).toString('utf8');
    } finally {
      c.string_free(ptr);
    }
  }

  toLowerString() {
    return readOwnedString(c.variant_to_lower_string(this.handle));
  }

  toUpperString() {
    return readOwnedString(c.variant_to_upper_string(this.handle));
  }

  trim() {
    return readOwnedString(c.variant_trim(this.handle));
  }

  setQuote() {
    return readOwnedString(c.variant_set_quote(this.handle));
  }

  setBacktick() {
    return readOwnedString(c.variant_set_backtick(this.handle));
  }

  setBackTick() {
    return this.setBacktick();
  }

  setDoubleQuote() {
    return readOwnedString(c.variant_set_double_quote(this.handle));
  }

  toCleanString() {
    return readOwnedString(c.variant_to_clean_string(this.handle));
  }

  // Typed conversions
  toBool() {
    return c.variant_to_bool(this.handle);
  }

  toInt64() {
    return BigInt(c.variant_to_i64(this.handle));
  }

  toLongLong() {
    return this.toInt64();
  }

  toUInt64() {
    return BigInt(c.variant_to_u64(this.handle));
  }

  toULongLong() {
    return this.toUInt64();
  }

  toDouble() {
    return c.variant_to_double(this.handle);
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
    const ptr = c.variant_to_blob(this.handle, outSize);
    if (!ptr) return new Uint8Array(0);
    try {
      const size = Number(outSize[0]);
      if (size === 0) return new Uint8Array(0);
      return koffi.decode(ptr, 'uint8', size);
    } finally {
      c.bytes_free(ptr);
    }
  }

  listSize() {
    return Number(c.variant_list_size(this.handle));
  }

  listAt(index) {
    return DbVariant.fromHandle(c.variant_list_at(this.handle, index));
  }

  toList() {
    const n = this.listSize();
    const out = new Array(n);
    for (let i = 0; i < n; i++) {
      out[i] = this.listAt(i);
    }
    return out;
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
      case VariantKind.LIST:
        return this.toList().map((item) => {
          const js = item.toJS();
          item.destroy();
          return js;
        });
      default:
        return null;
    }
  }

  contains(substr) {
    return c.variant_contains(this.handle, substr);
  }

  startsWith(prefix, caseSensitive = true) {
    return c.variant_starts_with(this.handle, prefix, caseSensitive);
  }

  equals(other) {
    const otherVar = toVariant(other);
    try {
      return c.variant_equals(this.handle, otherVar.handle);
    } finally {
      if (!(other instanceof DbVariant)) {
        otherVar.destroy();
      }
    }
  }
}

export class DbList extends NativeHandle {
  constructor(items = null, _rawHandle = null) {
    if (_rawHandle) {
      super(_rawHandle, c.list_destroy, 'DbList');
      return;
    }
    if (items && Array.isArray(items)) {
      const variants = items.map((item) => toVariant(item));
      try {
        const ptrs = variants.map((v) => v.handle);
        const h = checkHandle(c.list_create_from_array(ptrs, ptrs.length));
        super(h, c.list_destroy, 'DbList');
      } finally {
        for (let i = 0; i < variants.length; i++) {
          if (!(items[i] instanceof DbVariant)) {
            variants[i].destroy();
          }
        }
      }
    } else {
      super(checkHandle(c.list_create()), c.list_destroy, 'DbList');
    }
  }

  static fromHandle(handle) {
    return new DbList(null, checkHandle(handle));
  }

  clone() {
    const n = this.size();
    const items = new Array(n);
    for (let i = 0; i < n; i++) {
      items[i] = this.at(i);
    }
    try {
      return new DbList(items);
    } finally {
      for (const item of items) item.destroy();
    }
  }

  set(items) {
    const variants = items.map((item) => toVariant(item));
    try {
      const ptrs = variants.map((v) => v.handle);
      checkStatus(c.list_set(this.handle, ptrs, ptrs.length));
    } finally {
      for (let i = 0; i < variants.length; i++) {
        if (!(items[i] instanceof DbVariant)) {
          variants[i].destroy();
        }
      }
    }
    return this;
  }

  setList(items) {
    return this.set(items);
  }

  empty() {
    return this.size() === 0;
  }

  append(item) {
    const v = toVariant(item);
    try {
      checkStatus(c.list_append(this.handle, v.handle));
    } finally {
      if (!(item instanceof DbVariant)) {
        v.destroy();
      }
    }
    return this;
  }

  size() {
    return Number(c.list_size(this.handle));
  }

  at(index) {
    return DbVariant.fromHandle(c.list_at(this.handle, index));
  }

  toVariant() {
    return DbVariant.fromHandle(c.list_to_variant(this.handle));
  }

  toArray() {
    const n = this.size();
    const out = new Array(n);
    for (let i = 0; i < n; i++) {
      const v = this.at(i);
      out[i] = v.toJS();
      v.destroy();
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
  const temps = [];
  const ptrs = values.map((val) => {
    if (val instanceof DbVariant) return val.handle;
    const v = new DbVariant(val);
    temps.push(v);
    return v.handle;
  });
  try {
    return fn(ptrs);
  } finally {
    for (const t of temps) {
      t.destroy();
    }
  }
}

export function createNativeRow(obj) {
  const rowHandle = checkHandle(c.row_create());
  try {
    if (obj instanceof Map) {
      for (const [k, val] of obj.entries()) {
        const kVar = toVariant(k);
        const vVar = toVariant(val);
        try {
          checkStatus(c.row_set_variant_key(rowHandle, kVar.handle, vVar.handle));
        } finally {
          if (!(k instanceof DbVariant)) kVar.destroy();
          if (!(val instanceof DbVariant)) vVar.destroy();
        }
      }
    } else {
      for (const [k, val] of Object.entries(obj)) {
        const v = toVariant(val);
        try {
          checkStatus(c.row_set(rowHandle, k, v.handle));
        } finally {
          if (!(val instanceof DbVariant)) v.destroy();
        }
      }
    }
    return rowHandle;
  } catch (err) {
    c.row_destroy(rowHandle);
    throw err;
  }
}

export function readNativeRow(rowHandle, { asMap = false } = {}) {
  const n = Number(c.row_size(rowHandle));
  const entries = new Array(n);
  let allStrings = true;
  for (let i = 0; i < n; i++) {
    const outKey = [null];
    const outVal = [null];
    checkStatus(c.row_entry_at(rowHandle, i, outKey, outVal));
    const kVar = DbVariant.fromHandle(outKey[0]);
    const vVar = DbVariant.fromHandle(outVal[0]);
    try {
      if (kVar.kind() !== VariantKind.STRING) {
        allStrings = false;
      }
      entries[i] = [kVar.toJS(), vVar.toJS()];
    } finally {
      kVar.destroy();
      vVar.destroy();
    }
  }
  if (asMap || !allStrings) {
    return new Map(entries);
  }
  const obj = {};
  for (const [k, v] of entries) {
    obj[k] = v;
  }
  return obj;
}

export function createNativeBatch(rows) {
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
  const n = Number(c.batch_size(batchHandle));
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
