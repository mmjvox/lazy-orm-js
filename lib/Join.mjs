import {
  c,
  DBMS_TYPE,
  JoinRole,
  NativeHandle,
  checkHandle,
  checkStatus,
  readOwnedString,
} from './native.mjs';
import { AbstractLazy, LazyOrm } from './LazyOrm.mjs';

export class Joined {
  constructor(joinRole, joinedOne, joinedColumn, primaryColumn) {
    if (!(joinedOne instanceof AbstractLazy)) {
      throw new TypeError('Joined requires an AbstractLazy query instance for joinedOne');
    }
    this.joinRole = joinRole;
    this.joinedOne = joinedOne instanceof LazyOrm ? joinedOne.clone() : joinedOne.toGeneric();
    this.joinedColumn = String(joinedColumn);
    this.primaryColumn = String(primaryColumn);
  }

  get role() {
    return this.joinRole;
  }

  get joinedQuery() {
    return this.joinedOne;
  }

  destroy() {
    if (this.joinedOne) {
      this.joinedOne.destroy();
    }
  }
}

export class JoinAbstract extends NativeHandle {
  static Role = JoinRole;

  constructor(handle, className = 'JoinAbstract') {
    super(handle, c.join_destroy, className);
  }

  static createForDbms(dbms) {
    const h = checkHandle(c.join_create_for_dbms(dbms));
    if (dbms === DBMS_TYPE.MariaDB) {
      return new JoinMariadb(h);
    }
    return new JoinAbstract(h, 'JoinAbstract');
  }

  clone() {
    return new JoinAbstract(checkHandle(c.join_clone(this.handle)), this._className);
  }

  assign(other) {
    checkStatus(c.join_assign(this.handle, other.handle));
    return this;
  }

  setPrimary(primary) {
    checkStatus(c.join_set_primary(this.handle, primary.handle));
    return this;
  }

  primary() {
    return new LazyOrm(null, checkHandle(c.join_primary(this.handle)));
  }

  primaryOne() {
    return this.primary();
  }

  add(roleOrJoined, joinedQuery, joinedColumn, primaryColumn) {
    if (roleOrJoined instanceof Joined) {
      checkStatus(
        c.join_add(
          this.handle,
          roleOrJoined.joinRole,
          roleOrJoined.joinedOne.handle,
          roleOrJoined.joinedColumn,
          roleOrJoined.primaryColumn
        )
      );
      return this;
    }
    if (
      roleOrJoined &&
      typeof roleOrJoined === 'object' &&
      (roleOrJoined.joinedOne || roleOrJoined.joinedQuery)
    ) {
      const role = roleOrJoined.joinRole ?? roleOrJoined.role;
      const query = roleOrJoined.joinedOne ?? roleOrJoined.joinedQuery;
      checkStatus(
        c.join_add(
          this.handle,
          role,
          query.handle,
          roleOrJoined.joinedColumn,
          roleOrJoined.primaryColumn
        )
      );
      return this;
    }
    checkStatus(
      c.join_add(this.handle, roleOrJoined, joinedQuery.handle, joinedColumn, primaryColumn)
    );
    return this;
  }

  setJoins(entries) {
    if (!Array.isArray(entries)) {
      throw new TypeError('setJoins expects an array of Joined entries');
    }
    this.clear();
    for (const entry of entries) {
      if (Array.isArray(entry)) {
        this.add(entry[0], entry[1], entry[2], entry[3]);
      } else {
        this.add(entry);
      }
    }
    return this;
  }

  count() {
    return Number(c.join_count(this.handle));
  }

  entryAt(index) {
    const outRole = [0];
    const outQuery = [null];
    const outJoinedCol = [null];
    const outPrimaryCol = [null];
    checkStatus(
      c.join_entry_at(this.handle, index, outRole, outQuery, outJoinedCol, outPrimaryCol)
    );
    const query = new LazyOrm(null, checkHandle(outQuery[0]));
    const joinedColumn = readOwnedString(outJoinedCol[0]);
    const primaryColumn = readOwnedString(outPrimaryCol[0]);
    return {
      role: outRole[0],
      joinRole: outRole[0],
      joinedQuery: query,
      joinedOne: query,
      joinedColumn,
      primaryColumn,
    };
  }

  joins() {
    const n = this.count();
    const out = new Array(n);
    for (let i = 0; i < n; i++) {
      out[i] = this.entryAt(i);
    }
    return out;
  }

  clear() {
    c.join_clear(this.handle);
    return this;
  }

  toSql() {
    return readOwnedString(checkHandle(c.join_to_sql(this.handle)));
  }

  queryString() {
    return this.toSql();
  }

  toSqlTrimmed() {
    return readOwnedString(checkHandle(c.join_to_sql_trimmed(this.handle)));
  }

  query_with_trim_consecutive_spaces() {
    return this.toSqlTrimmed();
  }

  propertiesToJoinedString(query) {
    return readOwnedString(
      checkHandle(c.join_properties_to_joined_string(this.handle, query.handle))
    );
  }

  joinedToString(joinedOrIndex) {
    if (typeof joinedOrIndex === 'number' || typeof joinedOrIndex === 'bigint') {
      return readOwnedString(
        checkHandle(c.join_joined_to_string(this.handle, Number(joinedOrIndex)))
      );
    }
    if (joinedOrIndex && typeof joinedOrIndex === 'object') {
      const role = joinedOrIndex.joinRole ?? joinedOrIndex.role;
      const query = joinedOrIndex.joinedOne ?? joinedOrIndex.joinedQuery;
      if (!(query instanceof AbstractLazy)) {
        throw new TypeError('joinedToString requires a Joined entry with a query');
      }
      return readOwnedString(
        checkHandle(
          c.join_format_joined(
            this.handle,
            role,
            query.handle,
            joinedOrIndex.joinedColumn,
            joinedOrIndex.primaryColumn
          )
        )
      );
    }
    throw new TypeError('joinedToString expects an index or a Joined entry');
  }
}

export class JoinMariadb extends JoinAbstract {
  constructor(otherOrHandle = null, _rawHandle = null) {
    if (_rawHandle) {
      super(checkHandle(_rawHandle), 'JoinMariadb');
      return;
    }
    if (otherOrHandle instanceof JoinAbstract) {
      super(checkHandle(c.join_clone(otherOrHandle.handle)), 'JoinMariadb');
      return;
    }
    super(
      otherOrHandle ? checkHandle(otherOrHandle) : checkHandle(c.join_create_mariadb()),
      'JoinMariadb'
    );
  }

  clone() {
    return new JoinMariadb(null, c.join_clone(this.handle));
  }
}
