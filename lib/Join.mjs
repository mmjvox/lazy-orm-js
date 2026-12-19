import {
  c,
  DBMS_TYPE,
  JoinRole,
  NativeHandle,
  assertDenseArray,
  checkHandle,
  checkStatus,
  checkValue,
  isNativePointer,
  readOwnedString,
  validateNonNegativeInt,
} from './native.mjs';
import { AbstractLazy, LazyOrm } from './LazyOrm.mjs';

export class Joined {
  constructor(joinRole, joinedOne, joinedColumn, primaryColumn) {
    if (!(joinedOne instanceof AbstractLazy)) {
      throw new TypeError('Joined requires an AbstractLazy query instance for joinedOne');
    }
    const cloned = joinedOne instanceof LazyOrm ? joinedOne.clone() : joinedOne.toGeneric();
    try {
      this.joinRole = joinRole;
      this.joinedColumn = String(joinedColumn);
      this.primaryColumn = String(primaryColumn);
      this.joinedOne = cloned;
    } catch (err) {
      cloned.destroy();
      throw err;
    }
  }

  get isDestroyed() {
    return !this.joinedOne || this.joinedOne.isDestroyed;
  }

  get role() {
    if (this.isDestroyed) {
      throw new Error('Joined handle has been destroyed');
    }
    return this.joinRole;
  }

  get joinedQuery() {
    if (this.isDestroyed) {
      throw new Error('Joined handle has been destroyed');
    }
    return this.joinedOne;
  }

  destroy() {
    if (this.joinedOne) {
      this.joinedOne.destroy();
    }
  }

  close() {
    this.destroy();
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
      return new JoinMariadb(null, h);
    }
    return new JoinAbstract(h, 'JoinAbstract');
  }

  clone() {
    return new JoinAbstract(checkHandle(c.join_clone(this.handle)), this._className);
  }

  assign(other) {
    const selfHandle = this.handle;
    if (!(other instanceof JoinAbstract)) {
      throw new TypeError('JoinAbstract.assign expects a JoinAbstract instance');
    }
    checkStatus(c.join_assign(selfHandle, other.handle));
    return this;
  }

  setPrimary(primary) {
    const selfHandle = this.handle;
    if (!(primary instanceof AbstractLazy)) {
      throw new TypeError('JoinAbstract.setPrimary expects an AbstractLazy query instance');
    }
    checkStatus(c.join_set_primary(selfHandle, primary.handle));
    return this;
  }

  primary() {
    return new LazyOrm(null, checkHandle(c.join_primary(this.handle)));
  }

  primaryOne() {
    return this.primary();
  }

  add(roleOrJoined, joinedQuery, joinedColumn, primaryColumn) {
    const selfHandle = this.handle;
    if (roleOrJoined instanceof Joined) {
      checkStatus(
        c.join_add(
          selfHandle,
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
      if (!(query instanceof AbstractLazy)) {
        throw new TypeError('JoinAbstract.add requires a Joined entry with an AbstractLazy query');
      }
      checkStatus(
        c.join_add(
          selfHandle,
          role,
          query.handle,
          roleOrJoined.joinedColumn,
          roleOrJoined.primaryColumn
        )
      );
      return this;
    }
    if (!(joinedQuery instanceof AbstractLazy)) {
      throw new TypeError('JoinAbstract.add expects an AbstractLazy query instance');
    }
    checkStatus(
      c.join_add(selfHandle, roleOrJoined, joinedQuery.handle, joinedColumn, primaryColumn)
    );
    return this;
  }

  setJoins(entries) {
    void this.handle;
    assertDenseArray(entries, 'entries');
    for (const entry of entries) {
      if (Array.isArray(entry)) {
        if (!(entry[1] instanceof AbstractLazy)) {
          throw new TypeError('setJoins array entry requires an AbstractLazy query');
        }
        void entry[1].handle;
      } else if (entry instanceof Joined) {
        void entry.joinedOne.handle;
      } else if (entry && typeof entry === 'object' && (entry.joinedOne || entry.joinedQuery)) {
        const q = entry.joinedOne ?? entry.joinedQuery;
        if (!(q instanceof AbstractLazy)) {
          throw new TypeError('setJoins entry requires an AbstractLazy query');
        }
        void q.handle;
      } else {
        throw new TypeError('Invalid entry in setJoins');
      }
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
    return Number(checkValue(c.join_count(this.handle)));
  }

  entryAt(index) {
    const selfHandle = this.handle;
    const idx = validateNonNegativeInt(index, 'index');
    const outRole = [0];
    const outQuery = [null];
    const outJoinedCol = [null];
    const outPrimaryCol = [null];
    checkStatus(
      c.join_entry_at(selfHandle, idx, outRole, outQuery, outJoinedCol, outPrimaryCol)
    );
    let query = null;
    try {
      const jcPtr = outJoinedCol[0];
      outJoinedCol[0] = null;
      const joinedColumn = readOwnedString(checkHandle(jcPtr));

      const pcPtr = outPrimaryCol[0];
      outPrimaryCol[0] = null;
      const primaryColumn = readOwnedString(checkHandle(pcPtr));

      const qPtr = outQuery[0];
      outQuery[0] = null;
      query = new LazyOrm(null, checkHandle(qPtr));

      return {
        role: outRole[0],
        joinRole: outRole[0],
        joinedQuery: query,
        joinedOne: query,
        joinedColumn,
        primaryColumn,
      };
    } catch (err) {
      if (outJoinedCol[0]) c.string_free(outJoinedCol[0]);
      if (outPrimaryCol[0]) c.string_free(outPrimaryCol[0]);
      if (query) query.destroy();
      else if (outQuery[0]) c.query_destroy(outQuery[0]);
      throw err;
    }
  }

  joins() {
    const n = this.count();
    const out = [];
    try {
      for (let i = 0; i < n; i++) {
        out.push(this.entryAt(i));
      }
      return out;
    } catch (err) {
      for (const entry of out) {
        if (entry && entry.joinedQuery) entry.joinedQuery.destroy();
      }
      throw err;
    }
  }

  clear() {
    c.join_clear(this.handle);
    checkValue();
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
    const selfHandle = this.handle;
    if (!(query instanceof AbstractLazy)) {
      throw new TypeError('propertiesToJoinedString expects an AbstractLazy query instance');
    }
    return readOwnedString(
      checkHandle(c.join_properties_to_joined_string(selfHandle, query.handle))
    );
  }

  joinedToString(joinedOrIndex) {
    const selfHandle = this.handle;
    if (typeof joinedOrIndex === 'number' || typeof joinedOrIndex === 'bigint') {
      const idx = validateNonNegativeInt(joinedOrIndex, 'index');
      return readOwnedString(
        checkHandle(c.join_joined_to_string(selfHandle, Number(idx)))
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
            selfHandle,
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
  constructor(otherOrHandle = null, _rawHandle = undefined) {
    if (_rawHandle !== undefined) {
      super(checkHandle(_rawHandle), 'JoinMariadb');
      return;
    }
    if (otherOrHandle instanceof JoinAbstract) {
      super(checkHandle(c.join_clone(otherOrHandle.handle)), 'JoinMariadb');
      return;
    }
    if (otherOrHandle === null || otherOrHandle === undefined) {
      super(checkHandle(c.join_create_mariadb()), 'JoinMariadb');
      return;
    }
    if (isNativePointer(otherOrHandle)) {
      super(otherOrHandle, 'JoinMariadb');
      return;
    }
    throw new TypeError('JoinMariadb constructor expects a JoinAbstract instance or no arguments');
  }

  clone() {
    return new JoinMariadb(null, checkHandle(c.join_clone(this.handle)));
  }
}
