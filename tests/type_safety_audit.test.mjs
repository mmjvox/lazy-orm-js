import { test } from 'uvu';
import * as assert from 'uvu/assert';
import {
  DBMS_TYPE,
  Query,
  VariantKind,
  DbVariant,
  DbList,
  MariadbLazy,
  PostgreLazy,
  SqliteLazy,
  RawQuery,
  Result,
  ResultRow,
  JoinMariadb,
  Joined,
  JoinRole,
  TransactionMariadb,
} from '../index.mjs';
import { createNativeRow, readNativeRow, createNativeBatch, readNativeBatch } from '../lib/DbVariant.mjs';
import { c } from '../lib/native.mjs';

test('Numeric boundaries, 64-bit precision, and rejection of invalid/out-of-range inputs', () => {
  const cases = [
    [DbVariant.fromInt32(-2147483648), VariantKind.INT, -2147483648, -2147483648n],
    [DbVariant.fromInt32(2147483647), VariantKind.INT, 2147483647, 2147483647n],
    [DbVariant.fromUInt32(0), VariantKind.UINT, 0, 0n],
    [DbVariant.fromUInt32(4294967295), VariantKind.UINT, 4294967295, 4294967295n],
    [DbVariant.fromInt64(-(2n ** 63n)), VariantKind.INT, -(2n ** 63n), -(2n ** 63n)],
    [DbVariant.fromInt64(2n ** 63n - 1n), VariantKind.INT, 2n ** 63n - 1n, 2n ** 63n - 1n],
    [DbVariant.fromUInt64(2n ** 64n - 1n), VariantKind.UINT, 2n ** 64n - 1n, 2n ** 64n - 1n],
    [new DbVariant(Number.MAX_SAFE_INTEGER), VariantKind.INT, Number.MAX_SAFE_INTEGER, BigInt(Number.MAX_SAFE_INTEGER)],
    [new DbVariant(Number.MIN_SAFE_INTEGER), VariantKind.INT, Number.MIN_SAFE_INTEGER, BigInt(Number.MIN_SAFE_INTEGER)],
    [new DbVariant(Number.MAX_SAFE_INTEGER + 1), VariantKind.DOUBLE, Number.MAX_SAFE_INTEGER + 1, null],
  ];

  for (const [v, expectedKind, expectedJS, expectedBigInt] of cases) {
    try {
      assert.is(v.kind(), expectedKind);
      assert.is(v.toJS(), expectedJS);
      if (expectedBigInt !== null) {
        if (expectedKind === VariantKind.UINT) {
          assert.is(v.toUInt64(), expectedBigInt);
        } else {
          assert.is(v.toInt64(), expectedBigInt);
        }
      }
    } finally {
      v.destroy();
    }
  }

  // Float/Double edge values: NaN, Infinity, -Infinity, -0
  const vNaN = DbVariant.fromDouble(NaN);
  const vInf = DbVariant.fromDouble(Infinity);
  const vNegInf = DbVariant.fromDouble(-Infinity);
  const vNegZero = DbVariant.fromDouble(-0);
  try {
    assert.ok(Number.isNaN(vNaN.toJS()));
    assert.is(vInf.toJS(), Infinity);
    assert.is(vNegInf.toJS(), -Infinity);
    assert.ok(Object.is(vNegZero.toJS(), -0));
    assert.is(vNaN.equals(NaN), false);
  } finally {
    vNaN.destroy();
    vInf.destroy();
    vNegInf.destroy();
    vNegZero.destroy();
  }

  // Reject silent coercion / out-of-range / negative-unsigned / fractional-integer
  assert.throws(() => DbVariant.fromInt32(3.5), RangeError);
  assert.throws(() => DbVariant.fromInt32(2147483648), RangeError);
  assert.throws(() => DbVariant.fromInt32(-2147483649), RangeError);
  assert.throws(() => DbVariant.fromInt32(NaN), TypeError);
  assert.throws(() => DbVariant.fromInt32(null), TypeError);
  assert.throws(() => DbVariant.fromInt32('42'), TypeError);

  assert.throws(() => DbVariant.fromUInt32(-1), RangeError);
  assert.throws(() => DbVariant.fromUInt32(4294967296), RangeError);
  assert.throws(() => DbVariant.fromUInt32(1.25), RangeError);
  assert.throws(() => DbVariant.fromUInt32(null), TypeError);

  assert.throws(() => DbVariant.fromInt64(2n ** 63n), RangeError);
  assert.throws(() => DbVariant.fromInt64(-(2n ** 63n) - 1n), RangeError);
  assert.throws(() => DbVariant.fromInt64(1.5), RangeError);
  assert.throws(() => DbVariant.fromInt64(Number.MAX_SAFE_INTEGER + 1), RangeError);
  assert.throws(() => DbVariant.fromInt64(true), TypeError);
  assert.throws(() => DbVariant.fromInt64('10'), TypeError);

  assert.throws(() => DbVariant.fromUInt64(-1n), RangeError);
  assert.throws(() => DbVariant.fromUInt64(-1), RangeError);
  assert.throws(() => DbVariant.fromUInt64(2n ** 64n), RangeError);
  assert.throws(() => DbVariant.fromUInt64(false), TypeError);

  assert.throws(() => DbVariant.fromFloat(null), TypeError);
  assert.throws(() => DbVariant.fromFloat('1.5'), TypeError);
  assert.throws(() => DbVariant.fromDouble(undefined), TypeError);
  assert.throws(() => DbVariant.fromDouble(true), TypeError);
});

test('Strings, UTF-8 multi-byte, empty vs null, and embedded NUL round trips', () => {
  const utf8 = 'سلام دنیا 🚀 αβγ';
  const vUtf8 = new DbVariant(utf8);
  const vEmpty = new DbVariant('');
  const vNull = new DbVariant(null);
  const embedded = 'a\0b\0c';
  const vNul = new DbVariant(embedded);
  const vSurrogate = new DbVariant('\uD800');

  try {
    assert.is(vUtf8.kind(), VariantKind.STRING);
    assert.is(vUtf8.toJS(), utf8);
    assert.is(vUtf8.length(), Buffer.byteLength(utf8, 'utf8'));

    assert.is(vEmpty.kind(), VariantKind.STRING);
    assert.is(vEmpty.isNull(), false);
    assert.is(vEmpty.isEmpty(), true);
    assert.is(vEmpty.toJS(), '');

    assert.is(vNull.kind(), VariantKind.NULL);
    assert.is(vNull.isNull(), true);
    assert.is(vNull.toJS(), null);

    // Embedded NUL preservation across all string-returning and string-matching APIs
    assert.is(vNul.toString(), embedded);
    assert.is(vNul.toJS(), embedded);
    assert.is(vNul.length(), 5);
    assert.is(vNul.toUpperString(), 'A\0B\0C');
    assert.is(vNul.toLowerString(), 'a\0b\0c');
    assert.is(vNul.trim(), embedded);
    assert.is(vNul.setQuote(), `'${embedded}'`);
    assert.is(vNul.contains('\0b\0'), true);
    assert.is(vNul.contains('\0x'), false);
    assert.is(vNul.startsWith('a\0b', true), true);
    assert.is(vNul.startsWith('A\0B', false), true);
    assert.is(vNul.startsWith('A\0B', true), false);

    // Lone surrogate normalized cleanly to U+FFFD
    assert.is(vSurrogate.toString(), '\uFFFD');
  } finally {
    vUtf8.destroy();
    vEmpty.destroy();
    vNull.destroy();
    vNul.destroy();
    vSurrogate.destroy();
  }

  assert.throws(() => DbVariant.fromString(null), TypeError);
  assert.throws(() => DbVariant.fromString(123), TypeError);
});

test('Blobs, sliced TypedArrays with byteOffset, and unsupported TypedArray rejection', () => {
  const backing = new Uint8Array([10, 0, 20, 255, 30, 40]);
  const slice = backing.subarray(1, 5); // [0, 20, 255, 30]
  const bufSlice = Buffer.from([1, 2, 0, 4, 5]).subarray(1, 4); // [2, 0, 4]
  const emptyBlob = new Uint8Array(0);
  const ab = new Uint8Array([9, 8, 7]).buffer;

  const vSlice = new DbVariant(slice);
  const vBuf = DbVariant.fromBlob(bufSlice);
  const vEmpty = DbVariant.fromBlob(emptyBlob);
  const vAB = DbVariant.fromBlob(ab);

  try {
    assert.is(vSlice.kind(), VariantKind.BLOB);
    assert.is(vSlice.isBlob(), true);
    assert.equal(Array.from(vSlice.toBlob()), [0, 20, 255, 30]);
    assert.equal(Array.from(vSlice.toJS()), [0, 20, 255, 30]);

    assert.equal(Array.from(vBuf.toBlob()), [2, 0, 4]);
    assert.equal(Array.from(vEmpty.toBlob()), []);
    assert.is(vEmpty.isEmpty(), true);
    assert.equal(Array.from(vAB.toBlob()), [9, 8, 7]);
  } finally {
    vSlice.destroy();
    vBuf.destroy();
    vEmpty.destroy();
    vAB.destroy();
  }

  // Unsupported typed arrays and invalid blob inputs must be rejected
  assert.throws(() => new DbVariant(new Int16Array([1, 2])), TypeError);
  assert.throws(() => new DbVariant(new Float32Array([1.5])), TypeError);
  assert.throws(() => DbVariant.fromBlob(new Int16Array([256, 512])), TypeError);
  assert.throws(() => DbVariant.fromBlob(new DataView(new ArrayBuffer(4))), TypeError);
  assert.throws(() => DbVariant.fromBlob(5), TypeError);
  assert.throws(() => DbVariant.fromBlob(null), TypeError);
});

test('DbVariant type preservation, nested lists, alterString conversions, and equality', () => {
  const vEmptyList = new DbVariant([]);
  const vNested = new DbVariant([1, 'two', null, new Uint8Array([0, 9]), [true, 3.5]]);
  const vNumStr = new DbVariant('42');
  const vBestStr = new DbVariant('3.25');

  try {
    assert.is(vEmptyList.kind(), VariantKind.LIST);
    assert.is(vEmptyList.isNull(), false);
    assert.is(vEmptyList.isEmpty(), true);
    assert.equal(vEmptyList.toJS(), []);

    assert.is(vNested.kind(), VariantKind.LIST);
    assert.equal(vNested.toJS(), [1, 'two', null, new Uint8Array([0, 9]), [true, 3.5]]);

    vNumStr.alterStringToNumber();
    assert.is(vNumStr.kind(), VariantKind.DOUBLE);
    assert.is(vNumStr.toJS(), 42);

    vBestStr.alterStringToBestMatch();
    assert.is(vBestStr.kind(), VariantKind.DOUBLE);
    assert.is(vBestStr.toJS(), 3.25);
  } finally {
    vEmptyList.destroy();
    vNested.destroy();
    vNumStr.destroy();
    vBestStr.destroy();
  }
});

test('Row, Map, __proto__ safety, and Batch round trips', () => {
  const rowMap = new Map([
    ['strKey', 'val'],
    [42, 'intKey'],
    [9007199254740993n, 'bigKey'],
    [true, 'boolKey'],
  ]);
  const rowH = createNativeRow(rowMap);
  try {
    const out = readNativeRow(rowH);
    assert.ok(out instanceof Map);
    assert.is(out.get('strKey'), 'val');
    assert.is(out.get(42), 'intKey');
    assert.is(out.get(9007199254740993n), 'bigKey');
    assert.is(out.get(true), 'boolKey');
  } finally {
    c.row_destroy(rowH);
  }

  // __proto__ as plain object key must become an own enumerable property, not mutate prototype
  const protoObj = Object.defineProperty({}, '__proto__', {
    value: 'safeValue',
    enumerable: true,
    writable: true,
    configurable: true,
  });
  const protoRowH = createNativeRow(protoObj);
  try {
    const readBack = readNativeRow(protoRowH);
    assert.is(Object.getPrototypeOf(readBack), Object.prototype);
    assert.ok(Object.prototype.hasOwnProperty.call(readBack, '__proto__'));
    assert.is(readBack['__proto__'], 'safeValue');
  } finally {
    c.row_destroy(protoRowH);
  }

  // Reject non-Row objects
  assert.throws(() => createNativeRow([1, 2]), TypeError);
  assert.throws(() => createNativeRow(new Uint8Array([1, 2])), TypeError);
  assert.throws(() => createNativeRow(new Set([1, 2])), TypeError);
  assert.throws(() => createNativeRow(new Date()), TypeError);

  // Batch round trip
  const batchH = createNativeBatch([{ a: 1 }, { a: 2, b: new Uint8Array([7, 8]) }]);
  try {
    const rows = readNativeBatch(batchH);
    assert.equal(rows, [{ a: 1 }, { a: 2, b: new Uint8Array([7, 8]) }]);
  } finally {
    c.batch_destroy(batchH);
  }
});

test('Input validation: negative/fractional indices, counts, and sparse arrays', () => {
  const res = new Result();
  const row = new ResultRow();
  try {
    assert.throws(() => res.setAffectedRows(-1), RangeError);
    assert.throws(() => res.setAffectedRows(1.5), RangeError);
    assert.throws(() => res.setAffectedRows(null), TypeError);

    assert.throws(() => res.setInsertId(-1), RangeError);
    assert.throws(() => res.setInsertId(-1n), RangeError);
    assert.throws(() => res.setInsertId(2n ** 64n), RangeError);

    assert.throws(() => res.resize(-1), RangeError);
    assert.throws(() => res.rowAt(-1), RangeError);
    assert.throws(() => res.rowAt(0.5), RangeError);
    assert.throws(() => res.columnName(-1), RangeError);
    assert.throws(() => res.columnName(null), TypeError);
    assert.is(res.columnName(99), '');

    assert.throws(() => row.valueByIndex(-1), RangeError);
    assert.throws(() => row.valueByIndex(0.5), RangeError);

    // Sparse arrays rejected
    const sparse = [];
    sparse[0] = 'a';
    sparse[2] = 'b';
    assert.throws(() => res.setColumnNames(sparse), TypeError);
    assert.throws(() => new DbList(sparse), TypeError);

    const q = new MariadbLazy('users', Query.INSERT);
    try {
      assert.throws(() => q.setUniqueKeys(sparse), TypeError);
      assert.throws(() => q.setProperties(sparse), TypeError);
    } finally {
      q.destroy();
    }

    const tx = new TransactionMariadb();
    try {
      assert.throws(() => tx.queryAt(-1), RangeError);
      assert.throws(() => tx.queryAt(0.5), RangeError);
    } finally {
      tx.destroy();
    }

    const jm = new JoinMariadb();
    try {
      assert.throws(() => jm.entryAt(-1), RangeError);
      assert.throws(() => jm.joinedToString(-1), RangeError);
    } finally {
      jm.destroy();
    }
  } finally {
    row.destroy();
    res.destroy();
  }
});

test('SQL parameter type, ordering, and dialect parity across PostgreSQL, MariaDB, and SQLite', () => {
  const dialects = [
    ['pg', PostgreLazy, 'INSERT INTO "items" ("b","big","n","nul","s") VALUES ($1,$2,$3,$4,$5) ;', 'INSERT INTO items ("b","big","n","nul","s") VALUES ($1,$2,$3,$4,$5) ;'],
    ['maria', MariadbLazy, null, 'INSERT INTO items (`b`,`big`,`n`,`nul`,`s`) VALUES (?,?,?,?,?) ;'],
    ['sqlite', SqliteLazy, null, 'INSERT INTO items (`b`,`big`,`n`,`nul`,`s`) VALUES (?,?,?,?,?) ;'],
  ];

  for (const [, Cls, , expectedSql] of dialects) {
    const q = new Cls('items', Query.INSERT);
    q.setProperty('s', 'hello\0world');
    q.setProperty('n', null);
    q.setProperty('big', 9223372036854775807n);
    q.setProperty('b', new Uint8Array([0, 255, 42]));
    q.setProperty('nul', '');
    const pq = q.buildParameterized();
    try {
      assert.is(pq.sql, expectedSql);
      assert.equal(pq.paramsAsJS(), [
        new Uint8Array([0, 255, 42]),
        9223372036854775807n,
        null,
        '',
        'hello\0world',
      ]);
      assert.throws(() => pq.paramAt(-1), RangeError);
    } finally {
      pq.destroy();
      q.destroy();
    }
  }

  // RawQuery scan & contract validation
  const scan = RawQuery.scan('SELECT * FROM t WHERE id = $1 AND name = $2', DBMS_TYPE.Postgres);
  try {
    assert.is(scan.valid, true);
    assert.is(scan.tokens.length, 2);
    assert.is(scan.numberedContractSatisfied(2), true);
    assert.throws(() => scan.numberedContractSatisfied(-1), RangeError);
  } finally {
    scan.destroy();
  }
});

test.run();
