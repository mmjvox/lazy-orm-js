import {
  c,
  DBMS_TYPE,
  JoinRole,
  NativeHandle,
  checkHandle,
  checkStatus,
  readOwnedString,
} from './native.mjs';
import { AbstractLazy } from './LazyOrm.mjs';

export class JoinAbstract extends NativeHandle {
  static Role = JoinRole;

  constructor(handle, className = 'JoinAbstract') {
    super(handle, c.join_destroy, className);
  }

  static createForDbms(dbms) {
    return new JoinAbstract(checkHandle(c.join_create_for_dbms(dbms)), 'JoinAbstract');
  }

  clone() {
    return new JoinAbstract(checkHandle(c.join_clone(this.handle)), this._className);
  }

  setPrimary(primary) {
    checkStatus(c.join_set_primary(this.handle, primary.handle));
    return this;
  }

  primary() {
    return new AbstractLazy(checkHandle(c.join_primary(this.handle)));
  }

  add(role, joinedQuery, joinedColumn, primaryColumn) {
    checkStatus(c.join_add(this.handle, role, joinedQuery.handle, joinedColumn, primaryColumn));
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
    return {
      role: outRole[0],
      joinedQuery: new AbstractLazy(checkHandle(outQuery[0])),
      joinedColumn: readOwnedString(outJoinedCol[0]),
      primaryColumn: readOwnedString(outPrimaryCol[0]),
    };
  }

  clear() {
    c.join_clear(this.handle);
    return this;
  }

  toSql() {
    return readOwnedString(checkHandle(c.join_to_sql(this.handle)));
  }

  toSqlTrimmed() {
    return readOwnedString(checkHandle(c.join_to_sql_trimmed(this.handle)));
  }

  propertiesToJoinedString(query) {
    return readOwnedString(checkHandle(c.join_properties_to_joined_string(this.handle, query.handle)));
  }

  joinedToString(index) {
    return readOwnedString(checkHandle(c.join_joined_to_string(this.handle, index)));
  }
}

export class JoinMariadb extends JoinAbstract {
  constructor(_rawHandle = null) {
    super(
      _rawHandle ? checkHandle(_rawHandle) : checkHandle(c.join_create_mariadb()),
      'JoinMariadb'
    );
  }

  clone() {
    return new JoinMariadb(c.join_clone(this.handle));
  }
}
