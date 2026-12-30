import JBOD, { DataType, StructCodec, varints } from "jbod";
import { baseDataTypes, compoundTypes, unsupportedData } from "./__mocks__/data_type.cases.ts";
import "./expects/expect.ts";
import { describe, expect, test } from "vitest";

describe("encode", function () {
  test("anyRecord", function () {
    const data = { a: 1, b: 2, c: 3 };
    const buf = JBOD.encode(data);

    const k1 = [DataType.dyI32, 1, 97, varints.zigzagEncodeI32(1)];
    const k2 = [DataType.dyI32, 1, 98, varints.zigzagEncodeI32(2)];
    const k3 = [DataType.dyI32, 1, 99, varints.zigzagEncodeI32(3)];
    expect(Buffer.from(buf)).toEqual(Buffer.from([DataType.anyRecord, ...k1, ...k2, ...k3, 0]));
  });
  test("anyArray", function () {
    const data = [1, "a", null];
    const buf = JBOD.encode(data);

    const v1 = [DataType.dyI32, varints.zigzagEncodeI32(1)];
    const v2 = [DataType.string, 1, 97];
    const v3 = [DataType.null];
    expect(Buffer.from(buf)).toEqual(Buffer.from([DataType.anyArray, ...v1, ...v2, ...v3, 0]));
  });
  test("doubleArray", function () {
    const data: number[] = [1 / 3, 1 / 3, 1 / 3];
    const buf = JBOD.encode(data);
    expect(buf.byteLength).toBe(1 + 9 * data.length + 1);
    expect(JBOD.decode(buf).data).toEqual(data);
  });
});

describe("bigint (dyI64)", function () {
  const min = -(2n ** 63n);
  const max = 2n ** 63n - 1n;

  test("保留有符号 64 位边界的编码和嵌套值", function () {
    expect(Buffer.from(JBOD.encodeContent(min)).toString("hex")).toBe("ffffffffffffffffff01");
    expect(Buffer.from(JBOD.encodeContent(max)).toString("hex")).toBe("feffffffffffffffff01");
    const data = [min, 0n, max];
    const buf = JBOD.encode(data);
    expect(JBOD.decode(buf)).toEqual({ data, offset: buf.byteLength });
  });

  test.each([min - 1n, max + 1n, 2n ** 64n - 1n, 2n ** 69n])("拒绝越界值 %s", function (value) {
    expect(() => JBOD.encode(value)).toThrow(RangeError);
  });

  test("不携带类型时也拒绝越界值", function () {
    expect(() => JBOD.encodeContent(min - 1n)).toThrow(RangeError);
  });

  test("在创建嵌套对象的 writer 时拒绝越界值", function () {
    expect(() => JBOD.createWriter({ values: [max, max + 1n] })).toThrow(RangeError);
  });

  test("显式指定 dyI64 的字段遵循相同范围", function () {
    const codec = StructCodec.define({ id: { id: 1, type: "dyI64" } });
    expect(codec.decode(codec.encode({ id: min })).data).toEqual({ id: min });
    expect(() => codec.encode({ id: min - 1n })).toThrow(RangeError);
  });
});

describe("jbod fn", function () {
  test("encodeContent", function () {
    const data = [1, "a", null];
    const buf = JBOD.encode(data);
    const buf2 = JBOD.encodeContent(data);
    expect(buf2).toEqual(buf.subarray(1));
  });
  test("decode-offset", function () {
    const data = [1, "a", null];
    const res = JBOD.createWriter(data);
    const buf = new Uint8Array(res.byteLength + 4);
    res.encodeTo(buf, 4);
    expect(JBOD.decode(buf, 4).data).toEqual(data);
  });
});

/** 测试编码后再解码，确定数据正确性 */
describe("encode-decode", function () {
  describe.each(Object.entries({ ...baseDataTypes, ...compoundTypes }))("%s", function (type, cases) {
    test.each(cases as any[])("%s", function (data) {
      const buf = JBOD.encode(data);
      const { data: decodedData, offset } = JBOD.decode(buf);
      expect(decodedData).jbodEqual(data);
      expect(offset).toBe(buf.byteLength);
    });
  });
  test("array-string", function () {
    const data = ["ab", "cd", "ef", "gh"]; // 1+2+12
    const buf = JBOD.encode(data);
    const res = JBOD.decode(buf);
    expect(res.data).toEqual(data);
  });
  test("array-int", function () {
    const data = [1, 3, 4, 5, 6, 7];
    const buf = JBOD.encode(data);
    const res = JBOD.decode(buf);
    expect(res.data).toEqual(data);
  });
});

describe("不支持的数据类型", function () {
  //todo: function 待支持
  const fn = unsupportedData.function[0];
  test("function", function () {
    const u8Arr = JBOD.encode(fn);
    const data = JBOD.decode(u8Arr).data;
    expect(data).toBe(null);
  });
  test("function array", function () {
    const u8Arr = JBOD.encode([fn, fn]);
    const data = JBOD.decode(u8Arr).data;
    expect(data).toEqual([null, null]);
  });
});
