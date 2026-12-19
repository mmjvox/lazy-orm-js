import koffi from 'koffi';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { types } from 'util';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveLibraryPath() {
  if (process.env.LAZY_ORM_LIBRARY_PATH) {
    return process.env.LAZY_ORM_LIBRARY_PATH;
  }
  const platform = process.platform;
  const arch = process.arch;
  const ext = platform === 'win32' ? '.dll' : platform === 'darwin' ? '.dylib' : '.so';
  return path.join(__dirname, 'native', `${platform}-${arch}`, `liblazy-orm-wrapper${ext}`);
}

function loadNativeLibrary() {
  const libPath = resolveLibraryPath();
  const hasOverride = Boolean(process.env.LAZY_ORM_LIBRARY_PATH);

  if (!hasOverride && !fs.existsSync(libPath)) {
    throw new Error(
      `No prebuilt lazy-orm-wrapper native binary found for ${process.platform}-${process.arch} at "${libPath}". ` +
      `Set LAZY_ORM_LIBRARY_PATH to a compatible liblazy-orm-wrapper shared library.`
    );
  }

  try {
    return koffi.load(libPath);
  } catch (err) {
    throw new Error(
      `Failed to load lazy-orm-wrapper native library from "${libPath}": ${err.message}`,
      { cause: err }
    );
  }
}

const lib = loadNativeLibrary();

// =========================================================================
// Enums (matching lazyorm_c/types.h and lazy-orm-cpp)
// =========================================================================

export const Status = Object.freeze({
  OK: 0,
  ERR_NULL_HANDLE: 1,
  ERR_INVALID_ARG: 2,
  ERR_TYPE_MISMATCH: 3,
  ERR_OUT_OF_RANGE: 4,
  ERR_UNSUPPORTED: 5,
  ERR_EXCEPTION: 6,
});

export const DBMS_TYPE = Object.freeze({
  Postgres: 0,
  MariaDB: 1,
  Sqlite3: 2,
});

export const BuilderKind = Object.freeze({
  Generic: 0,
  Postgres: 1,
  MariaDB: 2,
  Sqlite3: 3,
});

export const Query = Object.freeze({
  UNDEFINED: -1,
  INIT: 0,
  INSERT: 10,
  SELECT: 11,
  UPDATE: 12,
  DELETE: 13,
  INSERT_UPDATE: 14,
  BULK_INSERT: 15,
  INSERT_IGNORE: 16,
  BULK_UPDATE: 17,
  SELECT_DISTINCT: 18,
  CONTAINS: 19,
  COUNT: 20,
  RAW_QUERY: 21,
});

export const Filters = Object.freeze({
  None: -10,
  ORDERBY: 1,
  ORDERBY_DESC: 2,
  ORDERBY_ASC: 3,
  LIMIT: 4,
  GROUPBY: 5,
});

export const Where = Object.freeze({
  NNone: -10,
  None: -10,
  WHERE: 0,
  AND: 1,
  OR: 2,
  NOT: 3,
});

export const NestedWhere = Where;

export const Having = Object.freeze({
  NNone: -10,
  None: -10,
  HAVING: 0,
  AND: 1,
  OR: 2,
  NOT: 3,
});

export const JoinRole = Object.freeze({
  LeftJoin: 0,
  RightJoin: 1,
  InnerJoin: 2,
  FullJoin: 3,
  CrossJoin: 4,
  LEFT: 0,
  RIGHT: 1,
  INNER: 2,
  FULL: 3,
  CROSS: 4,
});

export const QueryState = Object.freeze({
  UndefinedQuery: 0,
  QuerySuccess: 1,
  QueryFailed: 2,
  QueryExecuting: 3,
  NoResultQuery: 4,
  UNDEFINED: 0,
  SUCCESS: 1,
  FAILED: 2,
  EXECUTING: 3,
  NO_RESULT: 4,
});

export const Count = Object.freeze({
  COUNT_PROPS: 0,
});

export const Primary_Key = Object.freeze({
  PrimaryKey: 0,
});

export const Unique_Keys = Object.freeze({
  UniqueKeys: 0,
});

export const Primary = Object.freeze({
  Primary: 0,
});

export const Joins = Object.freeze({
  Joins: 0,
});

export const VariantKind = Object.freeze({
  NULL: 0,
  STRING: 1,
  UINT: 2,
  INT: 3,
  DOUBLE: 4,
  BOOL: 5,
  BLOB: 6,
  LIST: 7,
});

export const RawTokenStruct = koffi.struct('lazyorm_raw_token_t', {
  position: 'size_t',
  length: 'size_t',
  numbered: 'bool',
  index: 'uint64_t',
});

// =========================================================================
// C ABI Bindings
// =========================================================================

export const c = {
  // Core
  wrapper_version: lib.func('const char *lazyorm_wrapper_version()'),
  library_version: lib.func('const char *lazyorm_library_version()'),
  last_error: lib.func('const char *lazyorm_last_error()'),
  clear_error: lib.func('void lazyorm_clear_error()'),
  string_free: lib.func('void lazyorm_string_free(void *str)'),
  bytes_free: lib.func('void lazyorm_bytes_free(void *ptr)'),
  string_array_free: lib.func('void lazyorm_string_array_free(void *arr, size_t count)'),

  // Variant
  variant_create: lib.func('void *lazyorm_variant_create()'),
  variant_create_null: lib.func('void *lazyorm_variant_create_null()'),
  variant_create_bool: lib.func('void *lazyorm_variant_create_bool(bool value)'),
  variant_create_i32: lib.func('void *lazyorm_variant_create_i32(int32_t value)'),
  variant_create_u32: lib.func('void *lazyorm_variant_create_u32(uint32_t value)'),
  variant_create_i64: lib.func('void *lazyorm_variant_create_i64(int64_t value)'),
  variant_create_u64: lib.func('void *lazyorm_variant_create_u64(uint64_t value)'),
  variant_create_float: lib.func('void *lazyorm_variant_create_float(float value)'),
  variant_create_double: lib.func('void *lazyorm_variant_create_double(double value)'),
  variant_create_string: lib.func('void *lazyorm_variant_create_string(const char *value)'),
  variant_create_string_n: lib.func('void *lazyorm_variant_create_string_n(const uint8_t *value, size_t length)'),
  variant_create_blob: lib.func('void *lazyorm_variant_create_blob(const uint8_t *data, size_t size)'),
  variant_create_list: lib.func('void *lazyorm_variant_create_list(void **items, size_t count)'),
  variant_clone: lib.func('void *lazyorm_variant_clone(void *src)'),
  variant_destroy: lib.func('void lazyorm_variant_destroy(void *v)'),

  variant_set_null: lib.func('int lazyorm_variant_set_null(void *v)'),
  variant_set_bool: lib.func('int lazyorm_variant_set_bool(void *v, bool value)'),
  variant_set_i32: lib.func('int lazyorm_variant_set_i32(void *v, int32_t value)'),
  variant_set_u32: lib.func('int lazyorm_variant_set_u32(void *v, uint32_t value)'),
  variant_set_i64: lib.func('int lazyorm_variant_set_i64(void *v, int64_t value)'),
  variant_set_u64: lib.func('int lazyorm_variant_set_u64(void *v, uint64_t value)'),
  variant_set_float: lib.func('int lazyorm_variant_set_float(void *v, float value)'),
  variant_set_double: lib.func('int lazyorm_variant_set_double(void *v, double value)'),
  variant_set_string: lib.func('int lazyorm_variant_set_string(void *v, const char *value)'),
  variant_set_string_n: lib.func('int lazyorm_variant_set_string_n(void *v, const uint8_t *value, size_t length)'),
  variant_set_blob: lib.func('int lazyorm_variant_set_blob(void *v, const uint8_t *data, size_t size)'),
  variant_set_list: lib.func('int lazyorm_variant_set_list(void *v, void **items, size_t count)'),
  variant_set_variant: lib.func('int lazyorm_variant_set_variant(void *dst, void *src)'),
  variant_alter_string_to_best_match: lib.func('int lazyorm_variant_alter_string_to_best_match(void *v)'),
  variant_alter_string_to_number: lib.func('int lazyorm_variant_alter_string_to_number(void *v)'),

  variant_kind: lib.func('int lazyorm_variant_kind(void *v)'),
  variant_type_name: lib.func('void *lazyorm_variant_type_name(void *v)'),
  variant_is_null: lib.func('bool lazyorm_variant_is_null(void *v)'),
  variant_is_blob: lib.func('bool lazyorm_variant_is_blob(void *v)'),
  variant_is_list: lib.func('bool lazyorm_variant_is_list(void *v)'),
  variant_is_numeric: lib.func('bool lazyorm_variant_is_numeric(void *v)'),
  variant_is_empty: lib.func('bool lazyorm_variant_is_empty(void *v)'),
  variant_is_update: lib.func('bool lazyorm_variant_is_update(void *v)'),
  variant_length: lib.func('size_t lazyorm_variant_length(void *v)'),

  variant_to_string: lib.func('void *lazyorm_variant_to_string(void *v)'),
  variant_to_string_n: lib.func('void *lazyorm_variant_to_string_n(void *v, _Out_ size_t *out_length)'),
  variant_to_lower_string: lib.func('void *lazyorm_variant_to_lower_string(void *v)'),
  variant_to_lower_string_n: lib.func('void *lazyorm_variant_to_lower_string_n(void *v, _Out_ size_t *out_length)'),
  variant_to_upper_string: lib.func('void *lazyorm_variant_to_upper_string(void *v)'),
  variant_to_upper_string_n: lib.func('void *lazyorm_variant_to_upper_string_n(void *v, _Out_ size_t *out_length)'),
  variant_trim: lib.func('void *lazyorm_variant_trim(void *v)'),
  variant_trim_n: lib.func('void *lazyorm_variant_trim_n(void *v, _Out_ size_t *out_length)'),
  variant_set_quote: lib.func('void *lazyorm_variant_set_quote(void *v)'),
  variant_set_quote_n: lib.func('void *lazyorm_variant_set_quote_n(void *v, _Out_ size_t *out_length)'),
  variant_set_backtick: lib.func('void *lazyorm_variant_set_backtick(void *v)'),
  variant_set_backtick_n: lib.func('void *lazyorm_variant_set_backtick_n(void *v, _Out_ size_t *out_length)'),
  variant_set_double_quote: lib.func('void *lazyorm_variant_set_double_quote(void *v)'),
  variant_set_double_quote_n: lib.func('void *lazyorm_variant_set_double_quote_n(void *v, _Out_ size_t *out_length)'),
  variant_to_clean_string: lib.func('void *lazyorm_variant_to_clean_string(void *v)'),
  variant_to_clean_string_n: lib.func('void *lazyorm_variant_to_clean_string_n(void *v, _Out_ size_t *out_length)'),

  variant_to_bool: lib.func('bool lazyorm_variant_to_bool(void *v)'),
  variant_to_i64: lib.func('int64_t lazyorm_variant_to_i64(void *v)'),
  variant_to_u64: lib.func('uint64_t lazyorm_variant_to_u64(void *v)'),
  variant_to_double: lib.func('double lazyorm_variant_to_double(void *v)'),
  variant_to_blob: lib.func('void *lazyorm_variant_to_blob(void *v, _Out_ size_t *out_size)'),
  variant_list_size: lib.func('size_t lazyorm_variant_list_size(void *v)'),
  variant_list_at: lib.func('void *lazyorm_variant_list_at(void *v, size_t index)'),
  variant_contains: lib.func('bool lazyorm_variant_contains(void *v, const char *substr)'),
  variant_contains_n: lib.func('bool lazyorm_variant_contains_n(void *v, const uint8_t *substr, size_t length)'),
  variant_starts_with: lib.func('bool lazyorm_variant_starts_with(void *v, const char *prefix, bool case_sensitive)'),
  variant_starts_with_n: lib.func('bool lazyorm_variant_starts_with_n(void *v, const uint8_t *prefix, size_t length, bool case_sensitive)'),
  variant_equals: lib.func('bool lazyorm_variant_equals(void *a, void *b)'),
  variant_as: lib.func('void *lazyorm_variant_as(const char *column_name, const char *alias_name)'),

  // List
  list_create: lib.func('void *lazyorm_list_create()'),
  list_create_from_array: lib.func('void *lazyorm_list_create_from_array(void **items, size_t count)'),
  list_destroy: lib.func('void lazyorm_list_destroy(void *list)'),
  list_set: lib.func('int lazyorm_list_set(void *list, void **items, size_t count)'),
  list_append: lib.func('int lazyorm_list_append(void *list, void *item)'),
  list_size: lib.func('size_t lazyorm_list_size(void *list)'),
  list_at: lib.func('void *lazyorm_list_at(void *list, size_t index)'),
  list_to_variant: lib.func('void *lazyorm_list_to_variant(void *list)'),

  // Row
  row_create: lib.func('void *lazyorm_row_create()'),
  row_clone: lib.func('void *lazyorm_row_clone(void *src)'),
  row_destroy: lib.func('void lazyorm_row_destroy(void *row)'),
  row_set: lib.func('int lazyorm_row_set(void *row, const char *key, void *value)'),
  row_set_variant_key: lib.func('int lazyorm_row_set_variant_key(void *row, void *key, void *value)'),
  row_remove: lib.func('int lazyorm_row_remove(void *row, const char *key)'),
  row_remove_variant_key: lib.func('int lazyorm_row_remove_variant_key(void *row, void *key)'),
  row_clear: lib.func('void lazyorm_row_clear(void *row)'),
  row_size: lib.func('size_t lazyorm_row_size(void *row)'),
  row_contains: lib.func('bool lazyorm_row_contains(void *row, const char *key)'),
  row_contains_variant_key: lib.func('bool lazyorm_row_contains_variant_key(void *row, void *key)'),
  row_get: lib.func('void *lazyorm_row_get(void *row, const char *key)'),
  row_get_variant_key: lib.func('void *lazyorm_row_get_variant_key(void *row, void *key)'),
  row_entry_at: lib.func('int lazyorm_row_entry_at(void *row, size_t index, _Out_ void **out_key, _Out_ void **out_value)'),

  // Batch
  batch_create: lib.func('void *lazyorm_batch_create()'),
  batch_clone: lib.func('void *lazyorm_batch_clone(void *src)'),
  batch_destroy: lib.func('void lazyorm_batch_destroy(void *batch)'),
  batch_append_row: lib.func('int lazyorm_batch_append_row(void *batch, void *row)'),
  batch_clear: lib.func('void lazyorm_batch_clear(void *batch)'),
  batch_size: lib.func('size_t lazyorm_batch_size(void *batch)'),
  batch_row_at: lib.func('void *lazyorm_batch_row_at(void *batch, size_t index)'),

  // WhereFilter
  where_create: lib.func('void *lazyorm_where_create()'),
  where_create_raw: lib.func('void *lazyorm_where_create_raw(const char *sql_fragment)'),
  where_create_variant: lib.func('void *lazyorm_where_create_variant(void *variant)'),
  where_create_tokens: lib.func('void *lazyorm_where_create_tokens(void **tokens, size_t count)'),
  where_create_nested: lib.func('void *lazyorm_where_create_nested(void **filters, size_t count)'),
  where_clone: lib.func('void *lazyorm_where_clone(void *src)'),
  where_destroy: lib.func('void lazyorm_where_destroy(void *wf)'),
  where_append_tokens: lib.func('int lazyorm_where_append_tokens(void *wf, void **tokens, size_t count)'),
  where_append_nested: lib.func('int lazyorm_where_append_nested(void *wf, void **filters, size_t count)'),
  where_append_filter: lib.func('int lazyorm_where_append_filter(void *wf, void *other)'),
  where_set_nested: lib.func('int lazyorm_where_set_nested(void *wf, void **filters, size_t count)'),
  where_clear: lib.func('int lazyorm_where_clear(void *wf)'),
  where_is_empty: lib.func('bool lazyorm_where_is_empty(void *wf)'),
  where_equals: lib.func('bool lazyorm_where_equals(void *a, void *b)'),
  where_to_string: lib.func('void *lazyorm_where_to_string(void *wf)'),
  where_to_postgre_string: lib.func('void *lazyorm_where_to_postgre_string(void *wf)'),
  where_nested_count: lib.func('size_t lazyorm_where_nested_count(void *wf)'),
  where_nested_at: lib.func('void *lazyorm_where_nested_at(void *wf, size_t index)'),
  where_token_group_count: lib.func('size_t lazyorm_where_token_group_count(void *wf)'),
  where_token_group_size: lib.func('size_t lazyorm_where_token_group_size(void *wf, size_t group_index)'),
  where_token_at: lib.func('void *lazyorm_where_token_at(void *wf, size_t group_index, size_t token_index)'),

  // HavingFilter
  having_create: lib.func('void *lazyorm_having_create()'),
  having_create_raw: lib.func('void *lazyorm_having_create_raw(const char *sql_fragment)'),
  having_create_variant: lib.func('void *lazyorm_having_create_variant(void *variant)'),
  having_create_tokens: lib.func('void *lazyorm_having_create_tokens(void **tokens, size_t count)'),
  having_create_nested: lib.func('void *lazyorm_having_create_nested(void **filters, size_t count)'),
  having_from_where: lib.func('void *lazyorm_having_from_where(void *wf)'),
  having_to_where: lib.func('void *lazyorm_having_to_where(void *hf)'),
  having_clone: lib.func('void *lazyorm_having_clone(void *src)'),
  having_destroy: lib.func('void lazyorm_having_destroy(void *hf)'),
  having_append_tokens: lib.func('int lazyorm_having_append_tokens(void *hf, void **tokens, size_t count)'),
  having_append_nested: lib.func('int lazyorm_having_append_nested(void *hf, void **filters, size_t count)'),
  having_append_filter: lib.func('int lazyorm_having_append_filter(void *hf, void *other)'),
  having_set_nested: lib.func('int lazyorm_having_set_nested(void *hf, void **filters, size_t count)'),
  having_clear: lib.func('int lazyorm_having_clear(void *hf)'),
  having_is_empty: lib.func('bool lazyorm_having_is_empty(void *hf)'),
  having_equals: lib.func('bool lazyorm_having_equals(void *a, void *b)'),
  having_to_string: lib.func('void *lazyorm_having_to_string(void *hf)'),

  // Filter
  filter_create: lib.func('void *lazyorm_filter_create()'),
  filter_create_for_dbms: lib.func('void *lazyorm_filter_create_for_dbms(int dbms)'),
  filter_convert: lib.func('void *lazyorm_filter_convert(void *src, int dbms)'),
  filter_to_generic: lib.func('void *lazyorm_filter_to_generic(void *src)'),
  filter_clone: lib.func('void *lazyorm_filter_clone(void *src)'),
  filter_assign: lib.func('int lazyorm_filter_assign(void *dst, void *src)'),
  filter_destroy: lib.func('void lazyorm_filter_destroy(void *filter)'),
  filter_kind: lib.func('int lazyorm_filter_kind(void *filter)'),
  filter_reserved: lib.func('int lazyorm_filter_reserved(void *filter)'),
  filter_set_clause: lib.func('int lazyorm_filter_set_clause(void *filter, int clause, void **values, size_t count)'),
  filter_set_scalar: lib.func('int lazyorm_filter_set_scalar(void *filter, int clause, void *value)'),
  filter_clear_clause: lib.func('int lazyorm_filter_clear_clause(void *filter, int clause)'),
  filter_append: lib.func('int lazyorm_filter_append(void *filter, int clause, void *value)'),
  filter_set_tagged: lib.func('int lazyorm_filter_set_tagged(void *filter, void **values, size_t count)'),
  filter_reserve: lib.func('int lazyorm_filter_reserve(void *filter, int clause)'),
  filter_set_for_reserved: lib.func('int lazyorm_filter_set_for_reserved(void *filter, void **values, size_t count)'),
  filter_set_desc: lib.func('int lazyorm_filter_set_desc(void *filter, bool desc)'),
  filter_set_asc: lib.func('int lazyorm_filter_set_asc(void *filter, bool asc)'),
  filter_orderby_string: lib.func('void *lazyorm_filter_orderby_string(void *filter)'),
  filter_limit_string: lib.func('void *lazyorm_filter_limit_string(void *filter)'),
  filter_group_string: lib.func('void *lazyorm_filter_group_string(void *filter)'),
  filter_conditions_string: lib.func('void *lazyorm_filter_conditions_string(void *filter)'),
  filter_limit_count: lib.func('size_t lazyorm_filter_limit_count(void *filter)'),
  filter_limit_at: lib.func('void *lazyorm_filter_limit_at(void *filter, size_t index)'),
  filter_order_count: lib.func('size_t lazyorm_filter_order_count(void *filter)'),
  filter_order_at: lib.func('void *lazyorm_filter_order_at(void *filter, size_t index)'),
  filter_group_count: lib.func('size_t lazyorm_filter_group_count(void *filter)'),
  filter_group_at: lib.func('void *lazyorm_filter_group_at(void *filter, size_t index)'),

  // Query
  query_create: lib.func('void *lazyorm_query_create()'),
  query_create_for_dbms: lib.func('void *lazyorm_query_create_for_dbms(int dbms)'),
  query_create_with: lib.func('void *lazyorm_query_create_with(int dbms, const char *table_name, int query_type)'),
  query_clone: lib.func('void *lazyorm_query_clone(void *src)'),
  query_convert: lib.func('void *lazyorm_query_convert(void *src, int target_dbms)'),
  query_to_generic: lib.func('void *lazyorm_query_to_generic(void *src)'),
  query_assign: lib.func('int lazyorm_query_assign(void *dst, void *src)'),
  query_destroy: lib.func('void lazyorm_query_destroy(void *q)'),
  query_kind: lib.func('int lazyorm_query_kind(void *q)'),
  query_set_table_name: lib.func('int lazyorm_query_set_table_name(void *q, const char *table_name)'),
  query_table_name: lib.func('void *lazyorm_query_table_name(void *q)'),
  query_set_query_type: lib.func('int lazyorm_query_set_query_type(void *q, int query_type)'),
  query_type: lib.func('int lazyorm_query_type(void *q)'),
  query_set_property: lib.func('int lazyorm_query_set_property(void *q, const char *key, void *value)'),
  query_set_property_variant: lib.func('int lazyorm_query_set_property_variant(void *q, void *key, void *value)'),
  query_subscript_set_property: lib.func('int lazyorm_query_subscript_set_property(void *q, const char *key, void *value)'),
  query_subscript_get_property: lib.func('void *lazyorm_query_subscript_get_property(void *q, const char *key)'),
  query_add_property_key: lib.func('int lazyorm_query_add_property_key(void *q, const char *key)'),
  query_set_property_keys: lib.func('int lazyorm_query_set_property_keys(void *q, const char **keys, size_t count)'),
  query_set_properties_row: lib.func('int lazyorm_query_set_properties_row(void *q, void *row)'),
  query_set_batch_properties: lib.func('int lazyorm_query_set_batch_properties(void *q, void *batch)'),
  query_properties: lib.func('void *lazyorm_query_properties(void *q)'),
  query_batch_properties: lib.func('void *lazyorm_query_batch_properties(void *q)'),
  query_set_primary_key: lib.func('int lazyorm_query_set_primary_key(void *q, const char *primary_key)'),
  query_primary_key: lib.func('void *lazyorm_query_primary_key(void *q)'),
  query_set_unique_keys: lib.func('int lazyorm_query_set_unique_keys(void *q, const char **keys, size_t count)'),
  query_unique_keys: lib.func('void *lazyorm_query_unique_keys(void *q, _Out_ size_t *out_count)'),
  query_set_count_props: lib.func('int lazyorm_query_set_count_props(void *q, void **props, size_t count)'),
  query_count_props: lib.func('void *lazyorm_query_count_props(void *q)'),
  query_enable_distinct_select: lib.func('int lazyorm_query_enable_distinct_select(void *q, bool distinct)'),
  query_set_where: lib.func('int lazyorm_query_set_where(void *q, void *wf)'),
  query_append_where: lib.func('int lazyorm_query_append_where(void *q, void *wf)'),
  query_replace_where: lib.func('int lazyorm_query_replace_where(void *q, void *wf)'),
  query_where: lib.func('void *lazyorm_query_where(void *q)'),
  query_set_having: lib.func('int lazyorm_query_set_having(void *q, void *hf)'),
  query_append_having: lib.func('int lazyorm_query_append_having(void *q, void *hf)'),
  query_replace_having: lib.func('int lazyorm_query_replace_having(void *q, void *hf)'),
  query_having: lib.func('void *lazyorm_query_having(void *q)'),
  query_reserve_filter: lib.func('int lazyorm_query_reserve_filter(void *q, int filter_type)'),
  query_append_filter: lib.func('int lazyorm_query_append_filter(void *q, int filter_type, void *value)'),
  query_set_filter_clause: lib.func('int lazyorm_query_set_filter_clause(void *q, int filter_type, void **values, size_t count)'),
  query_set_filter: lib.func('int lazyorm_query_set_filter(void *q, void *filter)'),
  query_get_filter: lib.func('void *lazyorm_query_get_filter(void *q)'),
  query_set_order_desc: lib.func('int lazyorm_query_set_order_desc(void *q, bool desc)'),
  query_set_order_asc: lib.func('int lazyorm_query_set_order_asc(void *q, bool asc)'),
  query_to_sql: lib.func('void *lazyorm_query_to_sql(void *q)'),
  query_to_sql_for_dbms: lib.func('void *lazyorm_query_to_sql_for_dbms(void *q, int dbms)'),
  query_to_sql_trimmed: lib.func('void *lazyorm_query_to_sql_trimmed(void *q)'),
  query_to_sql_trimmed_for_dbms: lib.func('void *lazyorm_query_to_sql_trimmed_for_dbms(void *q, int dbms)'),
  trim_consecutive_spaces: lib.func('void *lazyorm_trim_consecutive_spaces(const char *sql)'),
  query_build_parameterized: lib.func('void *lazyorm_query_build_parameterized(void *q)'),
  query_build_parameterized_for_dbms: lib.func('void *lazyorm_query_build_parameterized_for_dbms(void *q, int dbms)'),

  // ParameterizedQuery
  parameterized_query_destroy: lib.func('void lazyorm_parameterized_query_destroy(void *pq)'),
  parameterized_query_sql: lib.func('const char *lazyorm_parameterized_query_sql(void *pq)'),
  parameterized_query_param_count: lib.func('size_t lazyorm_parameterized_query_param_count(void *pq)'),
  parameterized_query_param_at: lib.func('void *lazyorm_parameterized_query_param_at(void *pq, size_t index)'),

  // RawQuery
  raw_scan: lib.func('void *lazyorm_raw_scan(const char *sql, int dialect)'),
  raw_scan_result_destroy: lib.func('void lazyorm_raw_scan_result_destroy(void *scan)'),
  raw_scan_result_is_valid: lib.func('bool lazyorm_raw_scan_result_is_valid(void *scan)'),
  raw_scan_result_token_count: lib.func('size_t lazyorm_raw_scan_result_token_count(void *scan)'),
  raw_scan_result_token_at: lib.func('bool lazyorm_raw_scan_result_token_at(void *scan, size_t index, _Out_ lazyorm_raw_token_t *out_token)'),
  raw_numbered_contract_satisfied: lib.func('bool lazyorm_raw_numbered_contract_satisfied(void *scan, size_t param_count)'),
  raw_positional_contract_satisfied: lib.func('bool lazyorm_raw_positional_contract_satisfied(void *scan, size_t param_count)'),
  raw_resolve_parameters: lib.func('void *lazyorm_raw_resolve_parameters(void *properties, const char **shorthand_keys, size_t shorthand_count)'),
  raw_resolved_list_destroy: lib.func('void lazyorm_raw_resolved_list_destroy(void *list)'),
  raw_resolved_list_size: lib.func('size_t lazyorm_raw_resolved_list_size(void *list)'),
  raw_resolved_value_at: lib.func('void *lazyorm_raw_resolved_value_at(void *list, size_t index)'),
  raw_resolved_from_shorthand_at: lib.func('bool lazyorm_raw_resolved_from_shorthand_at(void *list, size_t index)'),
  raw_render_parameter: lib.func('void *lazyorm_raw_render_parameter(void *list, size_t index)'),

  // Join
  join_create_mariadb: lib.func('void *lazyorm_join_create_mariadb()'),
  join_create_for_dbms: lib.func('void *lazyorm_join_create_for_dbms(int dbms)'),
  join_clone: lib.func('void *lazyorm_join_clone(void *src)'),
  join_assign: lib.func('int lazyorm_join_assign(void *dst, void *src)'),
  join_destroy: lib.func('void lazyorm_join_destroy(void *join)'),
  join_set_primary: lib.func('int lazyorm_join_set_primary(void *join, void *primary)'),
  join_primary: lib.func('void *lazyorm_join_primary(void *join)'),
  join_add: lib.func('int lazyorm_join_add(void *join, int role, void *joined_query, const char *joined_column, const char *primary_column)'),
  join_count: lib.func('size_t lazyorm_join_count(void *join)'),
  join_entry_at: lib.func('int lazyorm_join_entry_at(void *join, size_t index, _Out_ int *out_role, _Out_ void **out_joined_query, _Out_ void **out_joined_column, _Out_ void **out_primary_column)'),
  join_clear: lib.func('void lazyorm_join_clear(void *join)'),
  join_to_sql: lib.func('void *lazyorm_join_to_sql(void *join)'),
  join_to_sql_trimmed: lib.func('void *lazyorm_join_to_sql_trimmed(void *join)'),
  join_properties_to_joined_string: lib.func('void *lazyorm_join_properties_to_joined_string(void *join, void *query)'),
  join_joined_to_string: lib.func('void *lazyorm_join_joined_to_string(void *join, size_t index)'),
  join_format_joined: lib.func('void *lazyorm_join_format_joined(void *join, int role, void *joined_query, const char *joined_column, const char *primary_column)'),

  // Transaction
  transaction_create: lib.func('void *lazyorm_transaction_create()'),
  transaction_create_for_dbms: lib.func('void *lazyorm_transaction_create_for_dbms(int dbms)'),
  transaction_clone: lib.func('void *lazyorm_transaction_clone(void *src)'),
  transaction_convert: lib.func('void *lazyorm_transaction_convert(void *src, int target_dbms)'),
  transaction_to_generic: lib.func('void *lazyorm_transaction_to_generic(void *src)'),
  transaction_assign: lib.func('int lazyorm_transaction_assign(void *dst, void *src)'),
  transaction_destroy: lib.func('void lazyorm_transaction_destroy(void *tx)'),
  transaction_kind: lib.func('int lazyorm_transaction_kind(void *tx)'),
  transaction_append: lib.func('int lazyorm_transaction_append(void *tx, void *query)'),
  transaction_count: lib.func('size_t lazyorm_transaction_count(void *tx)'),
  transaction_query_at: lib.func('void *lazyorm_transaction_query_at(void *tx, size_t index)'),
  transaction_to_sql: lib.func('void *lazyorm_transaction_to_sql(void *tx)'),
  transaction_to_sql_for_dbms: lib.func('void *lazyorm_transaction_to_sql_for_dbms(void *tx, int dbms)'),
  transaction_to_sql_without_beginning: lib.func('void *lazyorm_transaction_to_sql_without_beginning(void *tx)'),
  transaction_to_sql_without_beginning_for_dbms: lib.func('void *lazyorm_transaction_to_sql_without_beginning_for_dbms(void *tx, int dbms)'),
  transaction_to_sql_trimmed: lib.func('void *lazyorm_transaction_to_sql_trimmed(void *tx)'),
  transaction_to_sql_trimmed_for_dbms: lib.func('void *lazyorm_transaction_to_sql_trimmed_for_dbms(void *tx, int dbms)'),

  // ResultRow
  result_row_create: lib.func('void *lazyorm_result_row_create()'),
  result_row_clone: lib.func('void *lazyorm_result_row_clone(void *src)'),
  result_row_assign: lib.func('int lazyorm_result_row_assign(void *dst, void *src)'),
  result_row_swap: lib.func('int lazyorm_result_row_swap(void *a, void *b)'),
  result_row_clear: lib.func('void lazyorm_result_row_clear(void *row)'),
  result_row_destroy: lib.func('void lazyorm_result_row_destroy(void *row)'),
  result_row_size: lib.func('size_t lazyorm_result_row_size(void *row)'),
  result_row_insert: lib.func('int lazyorm_result_row_insert(void *row, const char *key, void *value)'),
  result_row_value_by_name: lib.func('void *lazyorm_result_row_value_by_name(void *row, const char *key, void *fallback)'),
  result_row_value_by_index: lib.func('void *lazyorm_result_row_value_by_index(void *row, uint64_t column_index)'),
  result_row_to_string: lib.func('void *lazyorm_result_row_to_string(void *row)'),
  result_row_to_indented_string: lib.func('void *lazyorm_result_row_to_indented_string(void *row)'),

  // Result
  result_create: lib.func('void *lazyorm_result_create()'),
  result_clone: lib.func('void *lazyorm_result_clone(void *src)'),
  result_assign: lib.func('int lazyorm_result_assign(void *dst, void *src)'),
  result_swap: lib.func('int lazyorm_result_swap(void *a, void *b)'),
  result_destroy: lib.func('void lazyorm_result_destroy(void *res)'),
  result_query_state: lib.func('int lazyorm_result_query_state(void *res)'),
  result_set_query_state: lib.func('int lazyorm_result_set_query_state(void *res, int state)'),
  result_has_error: lib.func('bool lazyorm_result_has_error(void *res)'),
  result_error_message: lib.func('void *lazyorm_result_error_message(void *res)'),
  result_set_error: lib.func('int lazyorm_result_set_error(void *res, const char *message)'),
  result_affected_rows: lib.func('size_t lazyorm_result_affected_rows(void *res)'),
  result_set_affected_rows: lib.func('int lazyorm_result_set_affected_rows(void *res, size_t count)'),
  result_insert_id: lib.func('uint64_t lazyorm_result_insert_id(void *res)'),
  result_set_insert_id: lib.func('int lazyorm_result_set_insert_id(void *res, uint64_t insert_id)'),
  result_columns_size: lib.func('size_t lazyorm_result_columns_size(void *res)'),
  result_column_name: lib.func('void *lazyorm_result_column_name(void *res, size_t index)'),
  result_column_names: lib.func('void *lazyorm_result_column_names(void *res, _Out_ size_t *out_count)'),
  result_set_column_names: lib.func('int lazyorm_result_set_column_names(void *res, const char **names, size_t count)'),
  result_row_count: lib.func('size_t lazyorm_result_row_count(void *res)'),
  result_row_at: lib.func('void *lazyorm_result_row_at(void *res, size_t index)'),
  result_value_at: lib.func('void *lazyorm_result_value_at(void *res, uint64_t index)'),
  result_set_row_at: lib.func('int lazyorm_result_set_row_at(void *res, size_t index, void *row)'),
  result_push_row: lib.func('int lazyorm_result_push_row(void *res, void *row)'),
  result_insert_row: lib.func('int lazyorm_result_insert_row(void *res, size_t index, void *row)'),
  result_assign_fill: lib.func('int lazyorm_result_assign_fill(void *res, size_t count, void *row)'),
  result_clear: lib.func('void lazyorm_result_clear(void *res)'),
  result_resize: lib.func('int lazyorm_result_resize(void *res, size_t count)'),
  result_resize_with: lib.func('int lazyorm_result_resize_with(void *res, size_t count, void *row)'),
  result_to_string: lib.func('void *lazyorm_result_to_string(void *res)'),
  result_to_indented_string: lib.func('void *lazyorm_result_to_indented_string(void *res)'),
};

// =========================================================================
// Helpers for Ownership, Strings, Errors, and GC Finalization
// =========================================================================

export function isNativePointer(value) {
  return types.isExternal(value);
}

export function readOwnedString(ptr) {
  if (!ptr) return null;
  try {
    return koffi.decode(ptr, 'char', -1);
  } finally {
    c.string_free(ptr);
  }
}

export function readOwnedStringN(ptr, byteLength) {
  if (!ptr) return null;
  try {
    const len = Number(byteLength);
    if (len === 0) return '';
    const bytes = koffi.decode(ptr, 'uint8', len);
    return Buffer.from(bytes).toString('utf8');
  } finally {
    c.string_free(ptr);
  }
}

export function readOwnedStringArray(ptr, count) {
  if (!ptr) {
    const err = c.last_error();
    if (err && err.length > 0) {
      throwLastError();
    }
    return [];
  }
  const n = Number(count);
  try {
    if (n === 0) return [];
    return Array.from(koffi.decode(ptr, koffi.array('string', n)));
  } finally {
    c.string_array_free(ptr, n);
  }
}

export function throwLastError(fallbackMessage = 'LazyOrm native error') {
  const msg = c.last_error();
  c.clear_error();
  throw new Error(msg && msg.length > 0 ? msg : fallbackMessage);
}

export function checkStatus(status, fallbackMessage = 'LazyOrm native error') {
  if (status !== Status.OK) {
    throwLastError(fallbackMessage);
  }
}

export function checkHandle(ptr, fallbackMessage = 'LazyOrm native call returned null') {
  if (!ptr) {
    throwLastError(fallbackMessage);
  }
  if (!isNativePointer(ptr)) {
    throw new TypeError('Invalid native pointer handle');
  }
  return ptr;
}

export function checkValue(value) {
  const err = c.last_error();
  if (err && err.length > 0) {
    c.clear_error();
    throw new Error(err);
  }
  return value;
}

const INT32_MIN = -2147483648;
const INT32_MAX = 2147483647;
const UINT32_MAX = 4294967295;
const INT64_MIN = -(2n ** 63n);
const INT64_MAX = 2n ** 63n - 1n;
const UINT64_MAX = 2n ** 64n - 1n;

export function validateInt32(value, name = 'value') {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    throw new TypeError(`${name} must be a 32-bit signed integer`);
  }
  if (!Number.isInteger(value) || value < INT32_MIN || value > INT32_MAX) {
    throw new RangeError(`${name} out of 32-bit signed integer range`);
  }
  return value;
}

export function validateUInt32(value, name = 'value') {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    throw new TypeError(`${name} must be a 32-bit unsigned integer`);
  }
  if (!Number.isInteger(value) || value < 0 || value > UINT32_MAX) {
    throw new RangeError(`${name} out of 32-bit unsigned integer range`);
  }
  return value;
}

export function validateInt64(value, name = 'value') {
  let b;
  if (typeof value === 'bigint') {
    b = value;
  } else if (typeof value === 'number' && !Number.isNaN(value)) {
    if (!Number.isSafeInteger(value)) {
      throw new RangeError(`${name} must be a safe integer or BigInt`);
    }
    b = BigInt(value);
  } else {
    throw new TypeError(`${name} must be a 64-bit signed integer or BigInt`);
  }
  if (b < INT64_MIN || b > INT64_MAX) {
    throw new RangeError(`${name} out of 64-bit signed integer range`);
  }
  return b;
}

export function validateUInt64(value, name = 'value') {
  let b;
  if (typeof value === 'bigint') {
    b = value;
  } else if (typeof value === 'number' && !Number.isNaN(value)) {
    if (!Number.isSafeInteger(value)) {
      throw new RangeError(`${name} must be a safe integer or BigInt`);
    }
    b = BigInt(value);
  } else {
    throw new TypeError(`${name} must be a 64-bit unsigned integer or BigInt`);
  }
  if (b < 0n || b > UINT64_MAX) {
    throw new RangeError(`${name} out of 64-bit unsigned integer range`);
  }
  return b;
}

export function validateNumber(value, name = 'value') {
  if (typeof value !== 'number') {
    throw new TypeError(`${name} must be a number`);
  }
  return value;
}

export function validateNonNegativeInt(value, name = 'index', { allowBigInt = false } = {}) {
  if (typeof value === 'bigint') {
    if (!allowBigInt) {
      throw new TypeError(`${name} must be a non-negative safe integer`);
    }
    if (value < 0n || value > UINT64_MAX) {
      throw new RangeError(`${name} out of unsigned 64-bit range`);
    }
    return value;
  }
  if (typeof value !== 'number' || Number.isNaN(value)) {
    throw new TypeError(`${name} must be a non-negative integer`);
  }
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${name} must be a non-negative safe integer`);
  }
  return allowBigInt ? BigInt(value) : value;
}

export function assertDenseArray(arr, name = 'array') {
  if (!Array.isArray(arr)) {
    throw new TypeError(`${name} must be an array`);
  }
  for (let i = 0; i < arr.length; i++) {
    if (!(i in arr)) {
      throw new TypeError(`${name} must not be a sparse array`);
    }
  }
  return arr;
}

const finalizer = new FinalizationRegistry((state) => {
  const h = state.handle;
  if (h) {
    state.handle = null;
    try {
      state.destroyFn(h);
    } catch {
      // Never allow exceptions to escape FinalizationRegistry callbacks.
    }
  }
});

/**
 * Base class for all native handle wrappers.
 * Provides safe GC finalization, idempotent destroy(), and use-after-free protection.
 */
export class NativeHandle {
  constructor(handle, destroyFn, className = 'NativeHandle') {
    if (typeof destroyFn !== 'function') {
      throw new TypeError(`Invalid destroy function for ${className}`);
    }
    if (handle !== null && handle !== undefined && !isNativePointer(handle)) {
      throw new TypeError(`Invalid native handle for ${className}`);
    }
    const normalizedHandle = handle ?? null;
    this._handle = normalizedHandle;
    this._destroyFn = destroyFn;
    this._className = className;
    this._state = null;
    this._unregisterToken = null;
    if (normalizedHandle) {
      const state = { handle: normalizedHandle, destroyFn };
      const token = {};
      this._state = state;
      this._unregisterToken = token;
      finalizer.register(this, state, token);
    }
  }

  get handle() {
    const h = this._state ? this._state.handle : null;
    if (!h) {
      throw new Error(`${this._className} handle has been destroyed`);
    }
    return h;
  }

  get isDestroyed() {
    return !(this._state && this._state.handle);
  }

  destroy() {
    const state = this._state;
    if (state && state.handle) {
      const h = state.handle;
      state.handle = null;
      this._handle = null;
      if (this._unregisterToken) {
        finalizer.unregister(this._unregisterToken);
        this._unregisterToken = null;
      }
      state.destroyFn(h);
    }
  }

  close() {
    this.destroy();
  }
}
