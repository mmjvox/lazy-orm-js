import { test } from 'uvu';
import * as assert from 'uvu/assert';
import {
  LazyOp,
  Query,
  Where,
  Filters,
  AbstractLazy,
  LazyOrm,
  MariadbLazy,
  PostgreLazy,
  SqliteLazy,
  DbList,
  DbVariant,
} from '../index.mjs';

test('LazyOp exports expected operation keys', () => {
  assert.is(LazyOp.SELECT, 'SELECT');
  assert.is(LazyOp.INSERT, 'INSERT');
  assert.is(LazyOp.UPDATE, 'UPDATE');
  assert.is(LazyOp.DELETE, 'DELETE');
  assert.is(LazyOp.INSERT_UPDATE, 'INSERT_UPDATE');
  assert.is(LazyOp.BULK_INSERT, 'BULK_INSERT');
  assert.is(LazyOp.INSERT_IGNORE, 'INSERT_IGNORE');
  assert.is(LazyOp.BULK_UPDATE, 'BULK_UPDATE');
  assert.is(LazyOp.WHERE, 'WHERE');
  assert.is(LazyOp.AND, 'AND');
  assert.is(LazyOp.OR, 'OR');
  assert.is(LazyOp.NOT, 'NOT');
  assert.is(LazyOp.HAVING, 'HAVING');
  assert.is(LazyOp.GROUPBY, 'GROUPBY');
  assert.is(LazyOp.ORDERBY, 'ORDERBY');
  assert.is(LazyOp.LIMIT, 'LIMIT');
  assert.is(LazyOp.PROPERTIES, 'properties');
});

test('SELECT with direct operation assignment and PROPERTIES', () => {
  const q = new MariadbLazy();
  try {
    q[LazyOp.SELECT] = 'admins';
    q[LazyOp.PROPERTIES] = ['id', 'username', 'roles', 'disabled', 'tries'];
    const sql = q.queryString();
    assert.ok(sql.includes('SELECT'), `expected SELECT in: ${sql}`);
    assert.ok(sql.includes('admins'), `expected admins in: ${sql}`);
    assert.ok(sql.includes('`username`'), `expected username in: ${sql}`);
    assert.is(q[LazyOp.SELECT], 'admins');
  } finally {
    q.destroy();
  }
});

test('SELECT with "<<" shorthand and filters', () => {
  const q = new MariadbLazy();
  try {
    q[LazyOp.SELECT] = 'student';
    q['<<'] = ['name', 'age', 'hair', '*'];
    q[LazyOp.GROUPBY] = ['group1', 'group2'];
    q[LazyOp.ORDERBY] = ['num1', 'num2'];
    q[LazyOp.LIMIT] = [11, 23];
    const list = new DbList([1, 5, 7, 9]);
    try {
      q[LazyOp.WHERE] = [['grade', 'in', list]];
    } finally {
      list.destroy();
    }
    const sql = q.queryString();
    assert.ok(sql.includes('SELECT'), sql);
    assert.ok(sql.includes('FROM student'), sql);
    assert.ok(sql.includes('WHERE'), sql);
    assert.ok(sql.includes('GROUP BY'), sql);
    assert.ok(sql.includes('ORDER BY'), sql);
    assert.ok(sql.includes('LIMIT'), sql);
  } finally {
    q.destroy();
  }
});

test('INSERT with direct operation assignment and ordinary property assignments', () => {
  const q = new MariadbLazy();
  try {
    q[LazyOp.INSERT] = 'admins';
    q['username'] = 'admin';
    q['password'] = 'secret';
    q['disabled'] = false;
    q['tries'] = 0;

    const sql = q.queryString();
    assert.ok(sql.includes('INSERT INTO admins'), sql);
    assert.ok(sql.includes('`username`'), sql);
    assert.ok(sql.includes("'admin'"), sql);
    assert.ok(sql.includes('`password`'), sql);
    assert.ok(sql.includes("'secret'"), sql);
    assert.ok(sql.includes('`disabled`'), sql);
    assert.ok(sql.includes('`tries`'), sql);
  } finally {
    q.destroy();
  }
});

test('UPDATE with property assignments and WHERE', () => {
  const q = new MariadbLazy();
  try {
    q[LazyOp.UPDATE] = 'admins';
    q['disabled'] = true;
    q['tries'] = 3;
    q[LazyOp.WHERE] = [['id', '=', 10]];

    const sql = q.queryString();
    assert.ok(sql.includes('UPDATE admins'), sql);
    assert.ok(sql.includes('SET'), sql);
    assert.ok(sql.includes('WHERE'), sql);
    assert.ok(sql.includes('`id` = 10') || sql.includes("`id` = '10'") || sql.includes('10'), sql);
  } finally {
    q.destroy();
  }
});

test('DELETE with WHERE', () => {
  const q = new MariadbLazy();
  try {
    q[LazyOp.DELETE] = 'admins';
    q[LazyOp.WHERE] = [['id', '=', 10]];

    const sql = q.queryString();
    assert.ok(sql.includes('DELETE FROM admins'), sql);
    assert.ok(sql.includes('WHERE'), sql);
  } finally {
    q.destroy();
  }
});

test('Nested WHERE expressions via subscript API', () => {
  const q = new MariadbLazy();
  try {
    q[LazyOp.SELECT] = 'users';
    q[LazyOp.WHERE] = [
      [['age', '>=', 18], Where.AND, ['active', '=', true]],
      Where.OR,
      ['role', '=', 'admin'],
    ];

    const sql = q.queryString();
    assert.ok(sql.includes('AND'), sql);
    assert.ok(sql.includes('OR'), sql);
    assert.ok(sql.includes('`age`'), sql);
    assert.ok(sql.includes('`role`'), sql);
  } finally {
    q.destroy();
  }
});

test('Parameterized query generation via subscript API', () => {
  const q = new PostgreLazy();
  try {
    q[LazyOp.INSERT] = 'users';
    q['username'] = 'ada';
    q['tries'] = 0;
    q['disabled'] = false;

    const pq = q.buildParameterized();
    try {
      assert.ok(pq.sql.includes('INSERT INTO'), pq.sql);
      assert.is(pq.paramCount(), 3);
      const params = pq.paramsAsJS();
      assert.ok(params.includes('ada'));
    } finally {
      pq.destroy();
    }
  } finally {
    q.destroy();
  }
});

test('Works across MariaDB, PostgreSQL, SQLite, and generic LazyOrm', () => {
  for (const Cls of [MariadbLazy, PostgreLazy, SqliteLazy, LazyOrm]) {
    const q = new Cls();
    try {
      assert.ok(q instanceof Cls);
      assert.ok(q instanceof AbstractLazy);
      q[LazyOp.SELECT] = 'items';
      q[LazyOp.PROPERTIES] = ['id', 'name'];
      q[LazyOp.WHERE] = [['id', '=', 1]];
      assert.is(q.queryType(), Query.SELECT);
      assert.is(q.tableName(), 'items');
      const sql = q.queryString();
      assert.ok(sql.includes('SELECT'), sql);
    } finally {
      q.destroy();
    }
  }
});

test('Reading properties via subscript API returns DbVariant', () => {
  const q = new MariadbLazy();
  try {
    q['username'] = 'admin';
    const val = q['username'];
    try {
      assert.ok(val instanceof DbVariant);
      assert.is(val.toJS(), 'admin');
    } finally {
      val.destroy();
    }
  } finally {
    q.destroy();
  }
});

test('Subscript API coexists with method-based API', () => {
  const q = new MariadbLazy('users', Query.SELECT);
  try {
    q.setProperties(['id', 'name']);
    q.setProperty('name', 'Ada');
    q.appendWhere(['id', '=', 10]);
    assert.is(q[LazyOp.SELECT], 'users');
    q['email'] = 'ada@example.com';
    const sql = q.queryString();
    assert.ok(sql.includes('users'), sql);
    assert.ok(sql.includes('email'), sql);
  } finally {
    q.destroy();
  }
});

test('Proxy preserves instanceof, methods, and safe idempotent destroy', () => {
  const q = new MariadbLazy();
  assert.ok(q instanceof MariadbLazy);
  assert.ok(q instanceof AbstractLazy);
  assert.is(typeof q.queryString, 'function');
  assert.is(q.then, undefined);
  assert.is(q.toJSON, undefined);
  q.destroy();
  q.destroy(); // idempotent
});

test('Repeated creation and disposal does not throw', () => {
  for (let i = 0; i < 100; i++) {
    const q = new MariadbLazy();
    q[LazyOp.SELECT] = 'users';
    q[LazyOp.PROPERTIES] = ['id'];
    q[LazyOp.WHERE] = [['id', '=', i]];
    q.queryString();
    q.destroy();
  }
});

test.run();
