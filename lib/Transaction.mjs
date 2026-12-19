import {
  c,
  BuilderKind,
  DBMS_TYPE,
  NativeHandle,
  checkHandle,
  checkStatus,
  checkValue,
  isNativePointer,
  readOwnedString,
  validateNonNegativeInt,
} from './native.mjs';
import { AbstractLazy, LazyOrm } from './LazyOrm.mjs';

export class Transaction extends NativeHandle {
  constructor(handle, className = 'Transaction') {
    super(handle, c.transaction_destroy, className);
  }

  static fromHandle(handle) {
    const h = checkHandle(handle);
    let kind;
    try {
      kind = checkValue(c.transaction_kind(h));
    } catch (err) {
      c.transaction_destroy(h);
      throw err;
    }
    switch (kind) {
      case BuilderKind.MariaDB:
        return new TransactionMariadb(null, h);
      case BuilderKind.Postgres:
        return new TransactionPostgre(null, h);
      case BuilderKind.Sqlite3:
        return new TransactionSqlite(null, h);
      default:
        return new LazyTransaction(null, h);
    }
  }

  kind() {
    return checkValue(c.transaction_kind(this.handle));
  }

  clone() {
    const h = checkHandle(c.transaction_clone(this.handle));
    if (this.constructor !== Transaction) {
      return new this.constructor(null, h);
    }
    return Transaction.fromHandle(h);
  }

  convertTo(dbms) {
    const h = checkHandle(c.transaction_convert(this.handle, dbms));
    switch (dbms) {
      case DBMS_TYPE.MariaDB:
        return new TransactionMariadb(null, h);
      case DBMS_TYPE.Postgres:
        return new TransactionPostgre(null, h);
      case DBMS_TYPE.Sqlite3:
        return new TransactionSqlite(null, h);
      default:
        return new LazyTransaction(null, h);
    }
  }

  toGeneric() {
    return new LazyTransaction(null, checkHandle(c.transaction_to_generic(this.handle)));
  }

  assign(other) {
    const selfHandle = this.handle;
    if (!(other instanceof Transaction)) {
      throw new TypeError('Transaction.assign expects a Transaction instance');
    }
    checkStatus(c.transaction_assign(selfHandle, other.handle));
    return this;
  }

  append(query) {
    const selfHandle = this.handle;
    if (!(query instanceof AbstractLazy)) {
      throw new TypeError('Transaction.append expects an AbstractLazy query');
    }
    checkStatus(c.transaction_append(selfHandle, query.handle));
    return this;
  }

  count() {
    return Number(checkValue(c.transaction_count(this.handle)));
  }

  queryAt(index) {
    const selfHandle = this.handle;
    const idx = validateNonNegativeInt(index, 'index');
    return new LazyOrm(null, checkHandle(c.transaction_query_at(selfHandle, idx)));
  }

  queries() {
    const n = this.count();
    const out = [];
    try {
      for (let i = 0; i < n; i++) {
        out.push(this.queryAt(i));
      }
      return out;
    } catch (err) {
      for (const q of out) q.destroy();
      throw err;
    }
  }

  toSql(dbms = undefined) {
    if (dbms !== undefined) {
      return readOwnedString(checkHandle(c.transaction_to_sql_for_dbms(this.handle, dbms)));
    }
    return readOwnedString(checkHandle(c.transaction_to_sql(this.handle)));
  }

  queryString(dbms = undefined) {
    return this.toSql(dbms);
  }

  toSqlWithoutBeginning(dbms = undefined) {
    if (dbms !== undefined) {
      return readOwnedString(
        checkHandle(c.transaction_to_sql_without_beginning_for_dbms(this.handle, dbms))
      );
    }
    return readOwnedString(checkHandle(c.transaction_to_sql_without_beginning(this.handle)));
  }

  queryStringWithoutBegining(dbms = undefined) {
    return this.toSqlWithoutBeginning(dbms);
  }

  queryStringWithoutBeginning(dbms = undefined) {
    return this.toSqlWithoutBeginning(dbms);
  }

  toSqlTrimmed(dbms = undefined) {
    if (dbms !== undefined) {
      return readOwnedString(checkHandle(c.transaction_to_sql_trimmed_for_dbms(this.handle, dbms)));
    }
    return readOwnedString(checkHandle(c.transaction_to_sql_trimmed(this.handle)));
  }

  query_with_trim_consecutive_spaces(dbms = undefined) {
    return this.toSqlTrimmed(dbms);
  }
}

function initTransactionQueries(tx, queries) {
  for (const q of queries) {
    tx.append(q);
  }
}

export class LazyTransaction extends Transaction {
  static DBMS_TYPE = DBMS_TYPE;

  constructor(queriesOrOther = null, _rawHandle = undefined) {
    if (_rawHandle !== undefined) {
      super(checkHandle(_rawHandle), 'LazyTransaction');
      return;
    }
    if (queriesOrOther instanceof Transaction) {
      super(checkHandle(c.transaction_to_generic(queriesOrOther.handle)), 'LazyTransaction');
      return;
    }
    if (Array.isArray(queriesOrOther)) {
      super(checkHandle(c.transaction_create()), 'LazyTransaction');
      try {
        initTransactionQueries(this, queriesOrOther);
      } catch (err) {
        this.destroy();
        throw err;
      }
      return;
    }
    if (queriesOrOther === null || queriesOrOther === undefined) {
      super(checkHandle(c.transaction_create()), 'LazyTransaction');
      return;
    }
    if (isNativePointer(queriesOrOther)) {
      super(queriesOrOther, 'LazyTransaction');
      return;
    }
    throw new TypeError('LazyTransaction constructor expects a Transaction, query array, or no arguments');
  }
}

export class TransactionMariadb extends Transaction {
  constructor(queriesOrOther = null, _rawHandle = undefined) {
    if (_rawHandle !== undefined) {
      super(checkHandle(_rawHandle), 'TransactionMariadb');
      return;
    }
    if (queriesOrOther instanceof Transaction) {
      super(
        checkHandle(c.transaction_convert(queriesOrOther.handle, DBMS_TYPE.MariaDB)),
        'TransactionMariadb'
      );
      return;
    }
    if (Array.isArray(queriesOrOther)) {
      super(checkHandle(c.transaction_create_for_dbms(DBMS_TYPE.MariaDB)), 'TransactionMariadb');
      try {
        initTransactionQueries(this, queriesOrOther);
      } catch (err) {
        this.destroy();
        throw err;
      }
      return;
    }
    if (queriesOrOther === null || queriesOrOther === undefined) {
      super(checkHandle(c.transaction_create_for_dbms(DBMS_TYPE.MariaDB)), 'TransactionMariadb');
      return;
    }
    if (isNativePointer(queriesOrOther)) {
      super(queriesOrOther, 'TransactionMariadb');
      return;
    }
    throw new TypeError('TransactionMariadb constructor expects a Transaction, query array, or no arguments');
  }
}

export class TransactionPostgre extends Transaction {
  constructor(queriesOrOther = null, _rawHandle = undefined) {
    if (_rawHandle !== undefined) {
      super(checkHandle(_rawHandle), 'TransactionPostgre');
      return;
    }
    if (queriesOrOther instanceof Transaction) {
      super(
        checkHandle(c.transaction_convert(queriesOrOther.handle, DBMS_TYPE.Postgres)),
        'TransactionPostgre'
      );
      return;
    }
    if (Array.isArray(queriesOrOther)) {
      super(checkHandle(c.transaction_create_for_dbms(DBMS_TYPE.Postgres)), 'TransactionPostgre');
      try {
        initTransactionQueries(this, queriesOrOther);
      } catch (err) {
        this.destroy();
        throw err;
      }
      return;
    }
    if (queriesOrOther === null || queriesOrOther === undefined) {
      super(checkHandle(c.transaction_create_for_dbms(DBMS_TYPE.Postgres)), 'TransactionPostgre');
      return;
    }
    if (isNativePointer(queriesOrOther)) {
      super(queriesOrOther, 'TransactionPostgre');
      return;
    }
    throw new TypeError('TransactionPostgre constructor expects a Transaction, query array, or no arguments');
  }
}

export class TransactionSqlite extends Transaction {
  constructor(queriesOrOther = null, _rawHandle = undefined) {
    if (_rawHandle !== undefined) {
      super(checkHandle(_rawHandle), 'TransactionSqlite');
      return;
    }
    if (queriesOrOther instanceof Transaction) {
      super(
        checkHandle(c.transaction_convert(queriesOrOther.handle, DBMS_TYPE.Sqlite3)),
        'TransactionSqlite'
      );
      return;
    }
    if (Array.isArray(queriesOrOther)) {
      super(checkHandle(c.transaction_create_for_dbms(DBMS_TYPE.Sqlite3)), 'TransactionSqlite');
      try {
        initTransactionQueries(this, queriesOrOther);
      } catch (err) {
        this.destroy();
        throw err;
      }
      return;
    }
    if (queriesOrOther === null || queriesOrOther === undefined) {
      super(checkHandle(c.transaction_create_for_dbms(DBMS_TYPE.Sqlite3)), 'TransactionSqlite');
      return;
    }
    if (isNativePointer(queriesOrOther)) {
      super(queriesOrOther, 'TransactionSqlite');
      return;
    }
    throw new TypeError('TransactionSqlite constructor expects a Transaction, query array, or no arguments');
  }
}
