import {
  c,
  Status,
  DBMS_TYPE,
  BuilderKind,
  Query,
  Filters,
  Where,
  NestedWhere,
  Having,
  JoinRole,
  QueryState,
  VariantKind,
  Count,
  Primary_Key,
  Unique_Keys,
  Primary,
  Joins,
} from './lib/native.mjs';
import { DbVariant, DbList, TypedRowKey } from './lib/DbVariant.mjs';
import { WhereFilter, WhereFilterPostgre, HavingFilter } from './lib/WhereFilter.mjs';
import {
  FilteringAbstractLazy,
  FilteringLazy,
  MariadbFilteringLazy,
  PostgreFilteringLazy,
  SqliteFilteringLazy,
} from './lib/FilteringLazy.mjs';
import {
  LazyOp,
  AbstractLazy,
  LazyOrm,
  MariadbLazy,
  PostgreLazy,
  SqliteLazy,
  ParameterizedQuery,
  RawQuery,
  RawScanResult,
} from './lib/LazyOrm.mjs';
import { Joined, JoinAbstract, JoinMariadb } from './lib/Join.mjs';
import {
  Transaction,
  LazyTransaction,
  TransactionMariadb,
  TransactionPostgre,
  TransactionSqlite,
} from './lib/Transaction.mjs';
import { Result, ResultRow } from './lib/Result.mjs';

export function wrapperVersion() {
  return c.wrapper_version();
}

export function libraryVersion() {
  return c.library_version();
}

export {
  // Enums & Tag Constants
  LazyOp,
  Status,
  DBMS_TYPE,
  BuilderKind,
  Query,
  Filters,
  Where,
  NestedWhere,
  Having,
  JoinRole,
  QueryState,
  VariantKind,
  Count,
  Primary_Key,
  Unique_Keys,
  Primary,
  Joins,

  // Variant & Data Model
  DbVariant,
  DbList,
  TypedRowKey,

  // Filters
  WhereFilter,
  WhereFilterPostgre,
  HavingFilter,
  FilteringAbstractLazy,
  FilteringLazy,
  MariadbFilteringLazy,
  PostgreFilteringLazy,
  SqliteFilteringLazy,

  // Query Builders & Parameterized / RawQuery
  AbstractLazy,
  LazyOrm,
  MariadbLazy,
  PostgreLazy,
  SqliteLazy,
  ParameterizedQuery,
  RawQuery,
  RawScanResult,

  // Joins
  Joined,
  JoinAbstract,
  JoinMariadb,

  // Transactions
  Transaction,
  LazyTransaction,
  TransactionMariadb,
  TransactionPostgre,
  TransactionSqlite,

  // Results
  Result,
  ResultRow,
};
