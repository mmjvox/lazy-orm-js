import { test } from 'uvu';
import * as assert from 'uvu/assert';
import {
  LazyOp,
  Query,
  DBMS_TYPE,
  AbstractLazy,
  LazyOrm,
  MariadbLazy,
  PostgreLazy,
  SqliteLazy,
  DbList,
  DbVariant,
} from '../index.mjs';
import { c } from '../lib/native.mjs';

test('LazyOp exports expected operation keys', () => {
  assert.is(LazyOp.SELECT, 'SELECT');
  assert.is(LazyOp.INSERT, 'INSERT');
  assert.is(LazyOp.UPDATE, 'UPDATE');
  assert.is(LazyOp.DELETE, 'DELETE');
  assert.is(LazyOp.INSERT_UPDATE, 'INSERT_UPDATE');
  assert.is(LazyOp.BULK_INSERT, 'BULK_INSERT');
  assert.is(LazyOp.INSERT_IGNORE, 'INSERT_IGNORE');
  assert.is(LazyOp.BULK_UPDATE, 'BULK_UPDATE');
  assert.is(LazyOp.FilterNone, 'None');
  assert.is(LazyOp.ORDERBY, 'ORDERBY');
  assert.is(LazyOp.LIMIT, 'LIMIT');
  assert.is(LazyOp.HAVING, 'HAVING');
  assert.is(LazyOp.GROUPBY, 'GROUPBY');
  assert.is(LazyOp.WhereNone, 'NNone');
  assert.is(LazyOp.WHERE, 'WHERE');
  assert.is(LazyOp.AND, 'AND');
  assert.is(LazyOp.OR, 'OR');
  assert.is(LazyOp.NOT, 'NOT');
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
    assert.ok(sql.includes("WHERE (`id` = '10')"), sql);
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
    q[LazyOp.PROPERTIES] = ['id', 'age'];
    q[LazyOp.WHERE] = [
      [['age', '>=', 18], 'AND', ['active', '=', true]],
      'OR',
      ['role', '=', 'admin'],
    ];

    const sql = q.queryString();
    assert.is(
      sql,
      "SELECT `age`,`id` FROM users WHERE (((`age` >= '18') AND (`active` = true)) OR (`role` = 'admin')) ;"
    );
  } finally {
    q.destroy();
  }
});

test('LazyOp.HAVING assignment and generated SQL', () => {
  const q = new MariadbLazy();
  try {
    q[LazyOp.SELECT] = 'orders';
    q[LazyOp.PROPERTIES] = ['user_id', 'COUNT(*) AS cnt'];
    q[LazyOp.GROUPBY] = ['user_id'];
    q[LazyOp.HAVING] = ['COUNT(*)', '>', 5];

    const sql = q.queryString();
    assert.is(sql, "SELECT `user_id`,COUNT(*) FROM orders GROUP BY `user_id` HAVING (`COUNT(*)` > '5') ;");
  } finally {
    q.destroy();
  }
});

test('LazyOp.AND, LazyOp.OR, LazyOp.NOT route to setNestedWhere matching historical behavior', () => {
  for (const op of [LazyOp.AND, LazyOp.OR, LazyOp.NOT]) {
    const q = new MariadbLazy();
    try {
      q[LazyOp.SELECT] = 'users';
      q[LazyOp.PROPERTIES] = ['id'];
      q[op] = [['a', '=', 1]];
      assert.is(q.queryString(), "SELECT `id` FROM users WHERE (`a` = '1') ;");
    } finally {
      q.destroy();
    }
  }
});

test('LazyOp.FilterNone and LazyOp.WhereNone match historical behavior', () => {
  const qFilterNone = new MariadbLazy();
  try {
    qFilterNone[LazyOp.SELECT] = 'users';
    qFilterNone[LazyOp.PROPERTIES] = ['id'];
    qFilterNone[LazyOp.FilterNone] = ['ignored'];
    assert.is(qFilterNone.queryString(), 'SELECT `id` FROM users;');
  } finally {
    qFilterNone.destroy();
  }

  const qWhereNone = new MariadbLazy();
  try {
    qWhereNone[LazyOp.SELECT] = 'users';
    qWhereNone[LazyOp.PROPERTIES] = ['id'];
    qWhereNone[LazyOp.WhereNone] = [['x', '=', 1]];
    assert.is(qWhereNone.queryString(), "SELECT `id` FROM users WHERE (`x` = '1') ;");
  } finally {
    qWhereNone.destroy();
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
      const sql = Cls === LazyOrm ? q.queryString(DBMS_TYPE.MariaDB) : q.queryString();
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

test('Property name collisions preserve class methods and inherited properties', () => {
  const q = new MariadbLazy();
  try {
    q[LazyOp.SELECT] = 'users';
    q[LazyOp.PROPERTIES] = ['id'];

    // Ordinary column names route to native storage.
    q['name'] = 'Alice';
    q['status'] = 'active';
    const nameVal = q['name'];
    try {
      assert.is(nameVal.toJS(), 'Alice');
    } finally {
      nameVal.destroy();
    }
    const sql = q.queryString();
    assert.ok(sql.includes('`name`'), sql);
    assert.ok(sql.includes('`status`'), sql);

    // Existing methods / Object.prototype keys remain intact (prop in target).
    assert.is(typeof q.queryString, 'function');
    assert.is(typeof q.toString, 'function');
    assert.is(typeof q.clone, 'function');
    assert.is(typeof q.destroy, 'function');
    assert.is(typeof q.constructor, 'function');
  } finally {
    q.destroy();
  }
});

test('Proxy behavior after clone(), convertTo(), toGeneric(), and fromHandle()', () => {
  const orig = new MariadbLazy();
  try {
    orig[LazyOp.SELECT] = 'users';
    orig[LazyOp.PROPERTIES] = ['id'];

    const cloned = orig.clone();
    try {
      assert.ok(cloned instanceof MariadbLazy);
      assert.is(cloned[LazyOp.SELECT], 'users');
      cloned[LazyOp.SELECT] = 'admins';
      assert.is(orig[LazyOp.SELECT], 'users');
      assert.is(cloned[LazyOp.SELECT], 'admins');
    } finally {
      cloned.destroy();
    }
    // Destroying clone must not affect original handle.
    assert.is(orig.isDestroyed, false);
    assert.is(orig[LazyOp.SELECT], 'users');

    const pg = orig.convertTo(DBMS_TYPE.Postgres);
    try {
      assert.ok(pg instanceof PostgreLazy);
      assert.is(pg[LazyOp.SELECT], 'users');
      pg[LazyOp.WHERE] = [['id', '=', 7]];
      assert.is(pg.queryString(), 'SELECT "id" FROM users WHERE ("id" = \'7\') ;');
    } finally {
      pg.destroy();
    }
    assert.is(orig.isDestroyed, false);

    const generic = orig.toGeneric();
    try {
      assert.ok(generic instanceof LazyOrm);
      assert.is(generic[LazyOp.SELECT], 'users');
      generic[LazyOp.PROPERTIES] = ['id', 'email'];
      assert.ok(generic.queryString(DBMS_TYPE.Sqlite3).includes('email'));
    } finally {
      generic.destroy();
    }

    const rawHandle = c.query_create_for_dbms(DBMS_TYPE.Sqlite3);
    const wrapped = AbstractLazy.fromHandle(rawHandle);
    try {
      assert.ok(wrapped instanceof SqliteLazy);
      wrapped[LazyOp.SELECT] = 'notes';
      wrapped[LazyOp.PROPERTIES] = ['id', 'body'];
      assert.is(wrapped[LazyOp.SELECT], 'notes');
      assert.ok(wrapped.queryString().includes('notes'));
    } finally {
      wrapped.destroy();
    }
  } finally {
    orig.destroy();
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

test('Proxy preserves instanceof, methods, finalizer registration, and safe idempotent destroy', () => {
  const q = new MariadbLazy();
  assert.ok(q instanceof MariadbLazy);
  assert.ok(q instanceof AbstractLazy);
  assert.is(typeof q.queryString, 'function');
  assert.is(q.then, undefined);
  assert.is(q.toJSON, undefined);
  assert.is(q.isDestroyed, false);
  assert.ok(q._unregisterToken !== null);
  q.destroy();
  assert.is(q.isDestroyed, true);
  assert.is(q._unregisterToken, null);
  q.destroy(); // idempotent
  assert.throws(() => q.queryString());
});

test('Repeated creation, cloning, conversion, and disposal does not throw or leak', () => {
  for (let i = 0; i < 100; i++) {
    const q = new MariadbLazy();
    try {
      q[LazyOp.SELECT] = 'users';
      q[LazyOp.PROPERTIES] = ['id'];
      q[LazyOp.WHERE] = [['id', '=', i]];
      q.queryString();

      const cpy = q.clone();
      try {
        cpy.queryString();
      } finally {
        cpy.destroy();
      }

      const pg = q.convertTo(DBMS_TYPE.Postgres);
      try {
        pg.queryString();
      } finally {
        pg.destroy();
      }
    } finally {
      q.destroy();
    }
  }
});

test.run();
