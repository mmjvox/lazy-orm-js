import {
  c,
  DBMS_TYPE,
  NativeHandle,
  checkHandle,
  checkStatus,
  readOwnedString,
} from './native.mjs';
import { AbstractLazy, LazyOrm } from './LazyOrm.mjs';

export class Transaction extends NativeHandle {
  constructor(handle, className = 'Transaction') {
    super(handle, c.transaction_destroy, className);
  }

  kind() {
    return c.transaction_kind(this.handle);
  }

  clone() {
    return new this.constructor(null, c.transaction_clone(this.handle));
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
    checkStatus(c.transaction_assign(this.handle, other.handle));
    return this;
  }

  append(query) {
    if (!(query instanceof AbstractLazy)) {
      throw new TypeError('Transaction.append expects an AbstractLazy query');
    }
    checkStatus(c.transaction_append(this.handle, query.handle));
    return this;
  }

  count() {
    return Number(c.transaction_count(this.handle));
  }

  queryAt(index) {
    return new LazyOrm(null, checkHandle(c.transaction_query_at(this.handle, index)));
  }

  queries() {
    const n = this.count();
    const out = new Array(n);
    for (let i = 0; i < n; i++) {
      out[i] = this.queryAt(i);
    }
    return out;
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

  constructor(queriesOrOther = null, _rawHandle = null) {
    if (_rawHandle) {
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
    super(
      queriesOrOther ? checkHandle(queriesOrOther) : checkHandle(c.transaction_create()),
      'LazyTransaction'
    );
  }
}

export class TransactionMariadb extends Transaction {
  constructor(queriesOrOther = null, _rawHandle = null) {
    if (_rawHandle) {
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
    super(
      queriesOrOther
        ? checkHandle(queriesOrOther)
        : checkHandle(c.transaction_create_for_dbms(DBMS_TYPE.MariaDB)),
      'TransactionMariadb'
    );
  }
}

export class TransactionPostgre extends Transaction {
  constructor(queriesOrOther = null, _rawHandle = null) {
    if (_rawHandle) {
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
    super(
      queriesOrOther
        ? checkHandle(queriesOrOther)
        : checkHandle(c.transaction_create_for_dbms(DBMS_TYPE.Postgres)),
      'TransactionPostgre'
    );
  }
}

export class TransactionSqlite extends Transaction {
  constructor(queriesOrOther = null, _rawHandle = null) {
    if (_rawHandle) {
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
    super(
      queriesOrOther
        ? checkHandle(queriesOrOther)
        : checkHandle(c.transaction_create_for_dbms(DBMS_TYPE.Sqlite3)),
      'TransactionSqlite'
    );
  }
}
