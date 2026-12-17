import {
  c,
  DBMS_TYPE,
  NativeHandle,
  checkHandle,
  checkStatus,
  readOwnedString,
} from './native.mjs';
import { AbstractLazy } from './LazyOrm.mjs';

export class Transaction extends NativeHandle {
  constructor(handle, className = 'Transaction') {
    super(handle, c.transaction_destroy, className);
  }

  kind() {
    return c.transaction_kind(this.handle);
  }

  clone() {
    return new this.constructor(c.transaction_clone(this.handle));
  }

  convertTo(dbms) {
    const h = checkHandle(c.transaction_convert(this.handle, dbms));
    switch (dbms) {
      case DBMS_TYPE.MariaDB:
        return new TransactionMariadb(h);
      case DBMS_TYPE.Postgres:
        return new TransactionPostgre(h);
      case DBMS_TYPE.Sqlite3:
        return new TransactionSqlite(h);
      default:
        return new LazyTransaction(h);
    }
  }

  toGeneric() {
    return new LazyTransaction(checkHandle(c.transaction_to_generic(this.handle)));
  }

  assign(other) {
    checkStatus(c.transaction_assign(this.handle, other.handle));
    return this;
  }

  append(query) {
    checkStatus(c.transaction_append(this.handle, query.handle));
    return this;
  }

  count() {
    return Number(c.transaction_count(this.handle));
  }

  queryAt(index) {
    return new AbstractLazy(checkHandle(c.transaction_query_at(this.handle, index)));
  }

  toSql(dbms = undefined) {
    if (dbms !== undefined) {
      return readOwnedString(checkHandle(c.transaction_to_sql_for_dbms(this.handle, dbms)));
    }
    return readOwnedString(checkHandle(c.transaction_to_sql(this.handle)));
  }

  toSqlWithoutBeginning(dbms = undefined) {
    if (dbms !== undefined) {
      return readOwnedString(
        checkHandle(c.transaction_to_sql_without_beginning_for_dbms(this.handle, dbms))
      );
    }
    return readOwnedString(checkHandle(c.transaction_to_sql_without_beginning(this.handle)));
  }

  toSqlTrimmed(dbms = undefined) {
    if (dbms !== undefined) {
      return readOwnedString(checkHandle(c.transaction_to_sql_trimmed_for_dbms(this.handle, dbms)));
    }
    return readOwnedString(checkHandle(c.transaction_to_sql_trimmed(this.handle)));
  }
}

export class LazyTransaction extends Transaction {
  constructor(_rawHandle = null) {
    super(
      _rawHandle ? checkHandle(_rawHandle) : checkHandle(c.transaction_create()),
      'LazyTransaction'
    );
  }
}

export class TransactionMariadb extends Transaction {
  constructor(_rawHandle = null) {
    super(
      _rawHandle
        ? checkHandle(_rawHandle)
        : checkHandle(c.transaction_create_for_dbms(DBMS_TYPE.MariaDB)),
      'TransactionMariadb'
    );
  }
}

export class TransactionPostgre extends Transaction {
  constructor(_rawHandle = null) {
    super(
      _rawHandle
        ? checkHandle(_rawHandle)
        : checkHandle(c.transaction_create_for_dbms(DBMS_TYPE.Postgres)),
      'TransactionPostgre'
    );
  }
}

export class TransactionSqlite extends Transaction {
  constructor(_rawHandle = null) {
    super(
      _rawHandle
        ? checkHandle(_rawHandle)
        : checkHandle(c.transaction_create_for_dbms(DBMS_TYPE.Sqlite3)),
      'TransactionSqlite'
    );
  }
}
