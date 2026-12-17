import {
  c,
  Status,
  DBMS_TYPE,
  BuilderKind,
  Query,
  Filters,
  Where,
  Having,
  JoinRole,
  QueryState,
  VariantKind,
} from './lib/native.mjs';
import { DbVariant, DbList } from './lib/DbVariant.mjs';
import { WhereFilter, HavingFilter } from './lib/WhereFilter.mjs';
import {
  FilteringAbstractLazy,
  FilteringLazy,
  MariadbFilteringLazy,
  PostgreFilteringLazy,
  SqliteFilteringLazy,
} from './lib/FilteringLazy.mjs';
import {
  AbstractLazy,
  LazyOrm,
  MariadbLazy,
  PostgreLazy,
  SqliteLazy,
  ParameterizedQuery,
  RawQuery,
  RawScanResult,
} from './lib/LazyOrm.mjs';
import { JoinAbstract, JoinMariadb } from './lib/Join.mjs';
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
  // Enums
  Status,
  DBMS_TYPE,
  BuilderKind,
  Query,
  Filters,
  Where,
  Having,
  JoinRole,
  QueryState,
  VariantKind,

  // Variant & Data Model
  DbVariant,
  DbList,

  // Filters
  WhereFilter,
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
