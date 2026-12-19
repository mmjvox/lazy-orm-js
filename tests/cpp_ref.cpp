#include "LazyOrm.h"
#include "MariadbLazy.h"
#include "PostgreLazy.h"
#include "SqliteLazy.h"
#include "JoinMariadb.h"
#include "TransactionMariadb.h"
#include "TransactionPostgre.h"
#include "TransactionSqlite.h"
#include "LazyTransaction.h"
#include "RawQueryHelper.h"
#include "WhereFilterPostgre.h"
#include "DbList.h"
#include "Result.h"
#include "ResultRow.h"

#include <cstdint>
#include <iostream>
#include <iomanip>
#include <map>
#include <sstream>
#include <vector>
#include <string>

static std::string jsonEscape(const std::string &s) {
    std::ostringstream oss;
    oss << '"';
    for (unsigned char c : s) {
        switch (c) {
            case '"':  oss << "\\\""; break;
            case '\\': oss << "\\\\"; break;
            case '\b': oss << "\\b"; break;
            case '\f': oss << "\\f"; break;
            case '\n': oss << "\\n"; break;
            case '\r': oss << "\\r"; break;
            case '\t': oss << "\\t"; break;
            default:
                if (c < 0x20) {
                    oss << "\\u00" << std::hex << std::setw(2) << std::setfill('0') << int(c);
                } else {
                    oss << char(c);
                }
        }
    }
    oss << '"';
    return oss.str();
}

static std::string variantToJson(const LazyOrm::DbVariant &v) {
    if (std::holds_alternative<std::monostate>(v)) return "{\"kind\":\"null\",\"value\":null}";
    if (std::holds_alternative<bool>(v)) {
        return std::string("{\"kind\":\"bool\",\"value\":") + (v.toBool() ? "true" : "false") + "}";
    }
    if (std::holds_alternative<LazyOrm::SignedIntegerVariant>(v)) {
        return "{\"kind\":\"int\",\"value\":" + jsonEscape(std::to_string(v.toLongLong())) + "}";
    }
    if (std::holds_alternative<LazyOrm::UnsignedIntegerVariant>(v)) {
        return "{\"kind\":\"uint\",\"value\":" + jsonEscape(std::to_string(v.toULongLong())) + "}";
    }
    if (std::holds_alternative<LazyOrm::SignedFloatingPointVariant>(v)) {
        std::ostringstream oss;
        oss << "{\"kind\":\"double\",\"value\":" << std::setprecision(17) << double(v.toLongDouble()) << "}";
        return oss.str();
    }
    if (std::holds_alternative<LazyOrm::BlobType>(v)) {
        const auto &bytes = std::get<LazyOrm::BlobType>(v);
        std::ostringstream oss;
        oss << "{\"kind\":\"blob\",\"value\":[";
        for (size_t i = 0; i < bytes.size(); ++i) {
            if (i > 0) oss << ",";
            oss << std::to_integer<int>(bytes[i]);
        }
        oss << "]}";
        return oss.str();
    }
    return "{\"kind\":\"string\",\"value\":" + jsonEscape(v.toString()) + "}";
}

static std::string pqToJson(const LazyOrm::ParameterizedQuery &pq) {
    std::ostringstream oss;
    oss << "{\"sql\":" << jsonEscape(pq.sql) << ",\"params\":[";
    for (size_t i = 0; i < pq.params.size(); ++i) {
        if (i > 0) oss << ",";
        oss << variantToJson(pq.params[i]);
    }
    oss << "]}";
    return oss.str();
}

static LazyOrm::HavingFilter buildDeepHavingFilter() {
    LazyOrm::HavingFilter c1({LazyOrm::DbVariant("[func]COUNT(*)"), LazyOrm::DbVariant(">"), LazyOrm::DbVariant(2)});
    LazyOrm::HavingFilter c2({LazyOrm::DbVariant("[func]SUM(score)"), LazyOrm::DbVariant(">="), LazyOrm::DbVariant(9007199254740993LL)});
    LazyOrm::HavingFilter c3({LazyOrm::DbVariant("[func]AVG(score)"), LazyOrm::DbVariant("<"), LazyOrm::DbVariant(5)});
    LazyOrm::HavingFilter innerRight1({c2, LazyOrm::HavingFilter("OR"), c3});
    LazyOrm::HavingFilter leftBranch({c1, LazyOrm::HavingFilter("AND"), innerRight1});

    LazyOrm::HavingFilter c4({LazyOrm::DbVariant("[func]MIN(age)"), LazyOrm::DbVariant("<"), LazyOrm::DbVariant(18)});
    LazyOrm::HavingFilter c5({LazyOrm::DbVariant("[func]MAX(age)"), LazyOrm::DbVariant(">"), LazyOrm::DbVariant(65)});
    LazyOrm::HavingFilter c6({LazyOrm::DbVariant("status"), LazyOrm::DbVariant("="), LazyOrm::DbVariant("vip")});
    LazyOrm::HavingFilter innerRight2({c5, LazyOrm::HavingFilter("OR"), c6});
    LazyOrm::HavingFilter rightBranch({c4, LazyOrm::HavingFilter("AND"), innerRight2});

    return LazyOrm::HavingFilter({leftBranch, LazyOrm::HavingFilter("OR NOT"), rightBranch});
}

int main() {
    std::cout << "{\n";

    // 1. MariadbLazy SELECT with nested WHERE, HAVING, GROUP BY, ORDER BY, LIMIT
    {
        LazyOrm::MariadbLazy q("student", LazyOrm::SELECT);
        q.setProperties({"age", "hair", "name"});
        LazyOrm::WhereFilter wf1({LazyOrm::DbVariant("grade"), LazyOrm::DbVariant("in"), LazyOrm::DbVariant(LazyOrm::DbListType({1, 5, 7, 9}))});
        LazyOrm::WhereFilter wf2({LazyOrm::DbVariant("active"), LazyOrm::DbVariant("="), LazyOrm::DbVariant(true)});
        LazyOrm::WhereFilter combined({wf1, LazyOrm::WhereFilter("AND"), wf2});
        q.setNestedWhere(combined);
        LazyOrm::HavingFilter hf({LazyOrm::DbVariant("COUNT(*)"), LazyOrm::DbVariant(">"), LazyOrm::DbVariant(2)});
        q.setNestedHaving(hf);
        q[LazyOrm::Filters::GROUPBY].setFilter(LazyOrm::Filters::GROUPBY, {"group1", "group2"});
        q[LazyOrm::Filters::ORDERBY].setFilter(LazyOrm::Filters::ORDERBY, {"num1", "num2"});
        q[LazyOrm::Filters::ORDERBY].setDESC(true);
        q[LazyOrm::Filters::LIMIT].setFilter(LazyOrm::Filters::LIMIT, {11, 23});

        std::cout << "  \"mariadb_select\": {\n"
                  << "    \"sql\": " << jsonEscape(q.queryString()) << ",\n"
                  << "    \"trimmed\": " << jsonEscape(q.query_with_trim_consecutive_spaces()) << ",\n"
                  << "    \"pq\": " << pqToJson(q.buildParameterized()) << "\n"
                  << "  },\n";
    }

    // 2. PostgreLazy INSERT with signed/unsigned 64-bit ints, bool, blob, null, string, safe int
    {
        LazyOrm::PostgreLazy q("users", LazyOrm::INSERT);
        q.setProperty("active", true);
        q.setProperty("bio", LazyOrm::DbVariant{});
        q.setProperty("flags", static_cast<unsigned long long>(18446744073709551615ULL));
        q.setProperty("id", static_cast<long long>(9007199254740993LL));
        q.setProperty("name", "Alice");
        q.setProperty("offset_val", static_cast<long long>(-9007199254740993LL));
        q.setProperty("payload", LazyOrm::BlobType{std::byte{0xde}, std::byte{0xad}, std::byte{0xbe}, std::byte{0xef}});
        q.setProperty("score", 42);

        std::cout << "  \"postgres_insert\": {\n"
                  << "    \"sql\": " << jsonEscape(q.queryString()) << ",\n"
                  << "    \"pq\": " << pqToJson(q.buildParameterized()) << "\n"
                  << "  },\n";
    }

    // 3. Nested HAVING parity (MariaDB & PostgreSQL, plus grouping distinction)
    {
        const LazyOrm::HavingFilter deepHf = buildDeepHavingFilter();

        LazyOrm::MariadbLazy ma("student", LazyOrm::SELECT);
        ma.setProperties({"name", "status"});
        ma[LazyOrm::Filters::GROUPBY].setFilter(LazyOrm::Filters::GROUPBY, {"name", "status"});
        ma.setNestedHaving(deepHf);

        LazyOrm::PostgreLazy pg("student", LazyOrm::SELECT);
        pg.setProperties({"name", "status"});
        pg[LazyOrm::Filters::GROUPBY].setFilter(LazyOrm::Filters::GROUPBY, {"name", "status"});
        pg.setNestedHaving(deepHf);

        // Grouping distinction: ((A AND B) OR C) vs (A AND (B OR C))
        LazyOrm::HavingFilter a({LazyOrm::DbVariant("[func]COUNT(*)"), LazyOrm::DbVariant(">"), LazyOrm::DbVariant(1)});
        LazyOrm::HavingFilter b({LazyOrm::DbVariant("status"), LazyOrm::DbVariant("="), LazyOrm::DbVariant("active")});
        LazyOrm::HavingFilter c({LazyOrm::DbVariant("role"), LazyOrm::DbVariant("="), LazyOrm::DbVariant("admin")});

        LazyOrm::HavingFilter leftGrouped({LazyOrm::HavingFilter({a, LazyOrm::HavingFilter("AND"), b}), LazyOrm::HavingFilter("OR"), c});
        LazyOrm::HavingFilter rightGrouped({a, LazyOrm::HavingFilter("AND"), LazyOrm::HavingFilter({b, LazyOrm::HavingFilter("OR"), c})});

        LazyOrm::MariadbLazy qLeft("users", LazyOrm::SELECT);
        qLeft.setProperties({"status", "role"});
        qLeft[LazyOrm::Filters::GROUPBY].setFilter(LazyOrm::Filters::GROUPBY, {"status", "role"});
        qLeft.setNestedHaving(leftGrouped);

        LazyOrm::MariadbLazy qRight("users", LazyOrm::SELECT);
        qRight.setProperties({"status", "role"});
        qRight[LazyOrm::Filters::GROUPBY].setFilter(LazyOrm::Filters::GROUPBY, {"status", "role"});
        qRight.setNestedHaving(rightGrouped);

        std::cout << "  \"nested_having\": {\n"
                  << "    \"having_str\": " << jsonEscape(deepHf.toString()) << ",\n"
                  << "    \"mariadb_sql\": " << jsonEscape(ma.queryString()) << ",\n"
                  << "    \"mariadb_trimmed\": " << jsonEscape(ma.query_with_trim_consecutive_spaces()) << ",\n"
                  << "    \"mariadb_pq\": " << pqToJson(ma.buildParameterized()) << ",\n"
                  << "    \"postgres_sql\": " << jsonEscape(pg.queryString()) << ",\n"
                  << "    \"postgres_trimmed\": " << jsonEscape(pg.query_with_trim_consecutive_spaces()) << ",\n"
                  << "    \"postgres_pq\": " << pqToJson(pg.buildParameterized()) << ",\n"
                  << "    \"left_grouped_sql\": " << jsonEscape(qLeft.query_with_trim_consecutive_spaces()) << ",\n"
                  << "    \"left_grouped_pq\": " << pqToJson(qLeft.buildParameterized()) << ",\n"
                  << "    \"right_grouped_sql\": " << jsonEscape(qRight.query_with_trim_consecutive_spaces()) << ",\n"
                  << "    \"right_grouped_pq\": " << pqToJson(qRight.buildParameterized()) << "\n"
                  << "  },\n";
    }

    // 4. Canonical C++ Row (std::map<DbVariant, DbVariant>) with colliding-string Variant keys
    {
        std::map<LazyOrm::DbVariant, LazyOrm::DbVariant> row;
        row[LazyOrm::DbVariant(1)] = LazyOrm::DbVariant("int-one");
        row[LazyOrm::DbVariant(std::string("1"))] = LazyOrm::DbVariant("str-one");
        row[LazyOrm::DbVariant(true)] = LazyOrm::DbVariant("bool-true");
        row[LazyOrm::DbVariant(std::string("true"))] = LazyOrm::DbVariant("str-true");
        row[LazyOrm::DbVariant(false)] = LazyOrm::DbVariant(false);
        row[LazyOrm::DbVariant(std::string("false"))] = LazyOrm::DbVariant{};
        row[LazyOrm::DbVariant(static_cast<long long>(9007199254740993LL))] = LazyOrm::DbVariant(static_cast<long long>(9223372036854775807LL));
        row[LazyOrm::DbVariant(static_cast<unsigned long long>(18446744073709551615ULL))] = LazyOrm::DbVariant(LazyOrm::BlobType{std::byte{0xca}, std::byte{0xfe}});

        std::cout << "  \"variant_row\": {\n"
                  << "    \"size\": " << row.size() << ",\n"
                  << "    \"entries\": [\n";
        size_t idx = 0;
        for (const auto &kv : row) {
            if (idx > 0) std::cout << ",\n";
            std::cout << "      {\"key\":" << variantToJson(kv.first)
                      << ",\"value\":" << variantToJson(kv.second) << "}";
            ++idx;
        }
        std::cout << "\n    ]\n"
                  << "  },\n";
    }

    // 5. SqliteLazy UPDATE with WHERE
    {
        LazyOrm::SqliteLazy q("items", LazyOrm::UPDATE);
        q.setProperty("title", "Updated");
        q.setProperty("count", 42);
        q.setNestedWhere(LazyOrm::WhereFilter({LazyOrm::DbVariant("id"), LazyOrm::DbVariant("="), LazyOrm::DbVariant(7)}));

        std::cout << "  \"sqlite_update\": {\n"
                  << "    \"sql\": " << jsonEscape(q.queryString()) << ",\n"
                  << "    \"pq\": " << pqToJson(q.buildParameterized()) << "\n"
                  << "  },\n";
    }

    // 6. MariadbLazy BULK_INSERT and BULK_UPDATE
    {
        LazyOrm::MariadbLazy bulkIns("users", LazyOrm::BULK_INSERT);
        bulkIns.setProperties({
            {{"id", 1}, {"name", "A"}},
            {{"id", 2}, {"name", "B"}}
        });

        LazyOrm::MariadbLazy bulkUpd("users", LazyOrm::BULK_UPDATE);
        bulkUpd.setPrimaryKey("id");
        bulkUpd.setProperties({
            {{"id", 1}, {"name", "A2"}},
            {{"id", 2}, {"name", "B2"}}
        });

        std::cout << "  \"mariadb_bulk_insert\": " << pqToJson(bulkIns.buildParameterized()) << ",\n";
        std::cout << "  \"mariadb_bulk_update_sql\": " << jsonEscape(bulkUpd.queryString()) << ",\n";
    }

    // 7. JoinMariadb
    {
        LazyOrm::MariadbLazy primary("users", LazyOrm::SELECT);
        primary.setProperties({"id", "name"});
        LazyOrm::MariadbLazy orders("orders", LazyOrm::SELECT);
        orders.setProperties({"total"});

        LazyOrm::JoinMariadb join;
        join[LazyOrm::Primary] = primary;
        join[LazyOrm::Joins] = {LazyOrm::Joined(LazyOrm::LeftJoin, orders, "user_id", "id")};

        std::cout << "  \"mariadb_join\": {\n"
                  << "    \"sql\": " << jsonEscape(join.queryString()) << ",\n"
                  << "    \"trimmed\": " << jsonEscape(join.query_with_trim_consecutive_spaces()) << "\n"
                  << "  },\n";
    }

    // 8. Transactions
    {
        LazyOrm::MariadbLazy q1("logs", LazyOrm::INSERT);
        q1.setProperty("msg", "hello");
        LazyOrm::TransactionMariadb txM;
        txM.append(q1);

        LazyOrm::PostgreLazy q2("logs", LazyOrm::INSERT);
        q2.setProperty("msg", "hello");
        LazyOrm::TransactionPostgre txP;
        txP.append(q2);

        LazyOrm::SqliteLazy q3("logs", LazyOrm::INSERT);
        q3.setProperty("msg", "hello");
        LazyOrm::TransactionSqlite txS;
        txS.append(q3);

        std::cout << "  \"tx_mariadb\": " << jsonEscape(txM.query_with_trim_consecutive_spaces()) << ",\n";
        std::cout << "  \"tx_postgres\": " << jsonEscape(txP.query_with_trim_consecutive_spaces()) << ",\n";
        std::cout << "  \"tx_sqlite\": " << jsonEscape(txS.query_with_trim_consecutive_spaces()) << ",\n";
    }

    // 9. RawQuery scan
    {
        auto scan = LazyOrm::RawQuery::scan("SELECT * FROM users WHERE id = $1 AND name = $2", LazyOrm::RawQuery::Dialect::PostgreSQL);
        std::cout << "  \"raw_scan\": {\n"
                  << "    \"valid\": " << (scan.valid ? "true" : "false") << ",\n"
                  << "    \"token_count\": " << scan.tokens.size() << ",\n"
                  << "    \"numbered_2\": " << (LazyOrm::RawQuery::numberedContractSatisfied(scan, 2) ? "true" : "false") << ",\n"
                  << "    \"numbered_1\": " << (LazyOrm::RawQuery::numberedContractSatisfied(scan, 1) ? "true" : "false") << ",\n"
                  << "    \"positional_2\": " << (LazyOrm::RawQuery::positionalContractSatisfied(scan, 2) ? "true" : "false") << "\n"
                  << "  },\n";
    }

    // 10. Phase 2 Public API & Semantic Parity Fixtures
    {
        std::cout << "  \"phase2_audit\": {\n";

        // 10a. Version & DbVariant embedded-NUL, formatting, alterations
        LazyOrm::DbVariant nulStr(std::string("ab\0cd", 5));
        LazyOrm::DbVariant backtickId("col_name");
        LazyOrm::DbVariant cleanFn("[func]COUNT(*)");
        LazyOrm::DbVariant bestMatch("12345");
        bestMatch.alterStringToBestMatchType();
        LazyOrm::DbVariant strNum("3.5");
        strNum.alterStringToNumber();
        LazyOrm::DbVariant u64Small(static_cast<unsigned long long>(42ULL));

        const auto filtersMap = backtickId.getFiltersToStringMap();

        std::cout << "    \"version\": " << jsonEscape(LazyOrm::AbstractLazy::version) << ",\n"
                  << "    \"nul_str\": {\"len\":" << nulStr.length() << ",\"str\":" << jsonEscape(nulStr.toString()) << "},\n"
                  << "    \"backtick\": " << jsonEscape(backtickId.setBackTick()) << ",\n"
                  << "    \"double_quote\": " << jsonEscape(backtickId.setDoubleQuote()) << ",\n"
                  << "    \"quote\": " << jsonEscape(backtickId.setQuote()) << ",\n"
                  << "    \"clean_fn\": " << jsonEscape(cleanFn.toCleanString()) << ",\n"
                  << "    \"best_match\": " << variantToJson(bestMatch) << ",\n"
                  << "    \"str_to_num\": " << variantToJson(strNum) << ",\n"
                  << "    \"u64_small\": {\"typeName\":" << jsonEscape(u64Small.typeName()) << ",\"val\":" << variantToJson(u64Small) << "},\n"
                  << "    \"filters_to_string_map\": [";
        size_t fmIdx = 0;
        for (const auto &entry : filtersMap) {
            if (fmIdx > 0) std::cout << ",";
            std::cout << "{\"key\":" << jsonEscape(entry.first)
                      << ",\"value\":" << static_cast<int>(entry.second) << "}";
            ++fmIdx;
        }
        std::cout << "],\n";

        // 10b. Brace-nested WhereFilter, WhereFilterPostgre, and operator= append
        LazyOrm::WhereFilter braceWf = {
            {
                {"age", ">=", 18},
                {"OR"},
                {"role", "=", "admin"}
            },
            {"AND NOT"},
            {"deleted", "=", true}
        };
        LazyOrm::WhereFilterPostgre braceWfPg(braceWf);
        LazyOrm::WhereFilter assignedWf({"a", "=", 1});
        assignedWf = LazyOrm::WhereFilter({"b", "=", 2});

        std::cout << "    \"brace_where_maria\": " << jsonEscape(braceWf.toString()) << ",\n"
                  << "    \"brace_where_pg\": " << jsonEscape(braceWfPg.toString()) << ",\n"
                  << "    \"assigned_where\": " << jsonEscape(assignedWf.toString()) << ",\n";

        // 10c. Filtering classes: tagged setFilter, reserved workflow, dialect copy conversion
        LazyOrm::MariadbFilteringLazy mfTagged;
        mfTagged.setFilter({"orderby_desc", "num1", "num2"});
        mfTagged.setFilter({"groupby", "g1", "g2"});
        mfTagged.setFilter({"limit", 5, 10});
        LazyOrm::PostgreFilteringLazy pfConverted(mfTagged);
        LazyOrm::SqliteFilteringLazy sfConverted(pfConverted);

        LazyOrm::MariadbFilteringLazy mfReserved;
        mfReserved[LazyOrm::Filters::ORDERBY_ASC] = LazyOrm::FilterVariant(std::vector<LazyOrm::DbVariant>{"c1", "c2"});
        mfReserved.setFilterForReserved({
            {LazyOrm::Filters::GROUPBY, LazyOrm::FilterVariant("g_res")},
            {LazyOrm::Filters::LIMIT, LazyOrm::FilterVariant(std::vector<LazyOrm::DbVariant>{20, 40})}
        });

        std::cout << "    \"filter_tagged_maria\": " << jsonEscape(mfTagged.filter_conditions_with_trim_consecutive_spaces()) << ",\n"
                  << "    \"filter_converted_pg\": " << jsonEscape(pfConverted.filter_conditions_with_trim_consecutive_spaces()) << ",\n"
                  << "    \"filter_converted_sqlite\": " << jsonEscape(sfConverted.filter_conditions_with_trim_consecutive_spaces()) << ",\n"
                  << "    \"filter_reserved_maria\": " << jsonEscape(mfReserved.filter_conditions_with_trim_consecutive_spaces()) << ",\n";

        // 10d. Query types: SELECT_DISTINCT, INSERT_UPDATE, INSERT_IGNORE, CONTAINS, COUNT, RAW_QUERY, conversions, where/having mutation
        LazyOrm::MariadbLazy qDist("users", LazyOrm::SELECT);
        qDist.setProperties({"name", "role"});
        qDist.enableDistinctSelect(true);

        LazyOrm::PostgreLazy qUpsert("users", LazyOrm::INSERT_UPDATE);
        qUpsert.setUniqueKeys({"email"});
        qUpsert.setProperty("email", "a@b.com");
        qUpsert.setProperty("name", "Ada");

        LazyOrm::SqliteLazy qIgnore("users", LazyOrm::INSERT_IGNORE);
        qIgnore.setProperty("id", 1);
        qIgnore.setProperty("name", "Ada");

        LazyOrm::PostgreLazy qContains("users", LazyOrm::CONTAINS);
        qContains.setNestedWhere(LazyOrm::WhereFilter({"id", "=", 9}));

        LazyOrm::MariadbLazy qCount("users", LazyOrm::SELECT);
        qCount.setCountType({"id", "[DISTINCT]role"});
        qCount.setProperty("COUNT(score)", "");
        qCount["COUNT(literal_col)"] = "kept";

        LazyOrm::PostgreLazy qRawPg("SELECT $2 AS second_val, $1 AS first_val", LazyOrm::RAW_QUERY);
        qRawPg.setProperty("p1", 100);
        qRawPg.setProperty("p2", "hello");

        LazyOrm::MariadbLazy qRawMa("SELECT ? FROM users WHERE id = ?", LazyOrm::RAW_QUERY);
        qRawMa << "*";
        qRawMa.setProperty("z_id", 77);

        // Conversion constructor preservation (MariaDB -> PostgreSQL -> Sqlite3 -> Generic)
        LazyOrm::MariadbLazy srcConv("orders", LazyOrm::SELECT);
        srcConv.setProperties({"id", "total"});
        srcConv.setNestedWhere(LazyOrm::WhereFilter({"total", ">", 50}));
        srcConv[LazyOrm::Filters::ORDERBY_DESC].setFilter(LazyOrm::Filters::ORDERBY_DESC, {"id"});
        srcConv[LazyOrm::Filters::LIMIT].setFilter(LazyOrm::Filters::LIMIT, {5});
        LazyOrm::PostgreLazy pgFromMa(srcConv);
        LazyOrm::SqliteLazy sqFromPg(pgFromMa);
        LazyOrm::LazyOrm genFromSq(sqFromPg);

        // setNestedWhere vs operator[](WHERE) duplicate append & clear
        LazyOrm::MariadbLazy qWhereMut("items", LazyOrm::SELECT);
        qWhereMut << "id";
        LazyOrm::WhereFilter sameCond({"id", ">", 1});
        qWhereMut.setNestedWhere(sameCond);
        qWhereMut.setNestedWhere(sameCond); // idempotent when mWhereFilter == sameCond
        const std::string afterSetTwice = qWhereMut.queryString();
        qWhereMut[LazyOrm::WHERE] = sameCond; // unconditional append!
        const std::string afterSubscriptAppend = qWhereMut.queryString();
        qWhereMut[LazyOrm::WHERE].setWhereFilterVector({}); // clear!
        const std::string afterClear = qWhereMut.queryString();

        std::cout << "    \"select_distinct\": " << jsonEscape(qDist.queryString()) << ",\n"
                  << "    \"pg_upsert\": " << pqToJson(qUpsert.buildParameterized()) << ",\n"
                  << "    \"sqlite_insert_ignore\": " << pqToJson(qIgnore.buildParameterized()) << ",\n"
                  << "    \"pg_contains\": " << pqToJson(qContains.buildParameterized()) << ",\n"
                  << "    \"count_select_sql\": " << jsonEscape(qCount.queryString()) << ",\n"
                  << "    \"raw_pg\": {\"sql\":" << jsonEscape(qRawPg.queryString()) << ",\"pq\":" << pqToJson(qRawPg.buildParameterized()) << "},\n"
                  << "    \"raw_ma\": {\"sql\":" << jsonEscape(qRawMa.queryString()) << ",\"pq\":" << pqToJson(qRawMa.buildParameterized()) << "},\n"
                  << "    \"conv_pg_pq\": " << pqToJson(pgFromMa.buildParameterized()) << ",\n"
                  << "    \"conv_sq_pq\": " << pqToJson(sqFromPg.buildParameterized()) << ",\n"
                  << "    \"conv_gen_ma_sql\": " << jsonEscape(genFromSq.queryString(LazyOrm::LazyOrm::MariaDB)) << ",\n"
                  << "    \"where_set_twice\": " << jsonEscape(afterSetTwice) << ",\n"
                  << "    \"where_subscript_append\": " << jsonEscape(afterSubscriptAppend) << ",\n"
                  << "    \"where_cleared\": " << jsonEscape(afterClear) << ",\n";

        // 10e. JoinMariadb: Joined struct, InnerJoin + CrossJoin, propertiesToJoinedString, joinedToString, operator=
        LazyOrm::MariadbLazy jUsers("users", LazyOrm::SELECT);
        jUsers.setProperties({"id", "name"});
        LazyOrm::MariadbLazy jOrders("orders", LazyOrm::SELECT);
        jOrders.setProperties({"total"});
        LazyOrm::MariadbLazy jFlags("flags", LazyOrm::SELECT);
        jFlags.setProperties({"flag"});

        LazyOrm::Joined j1(LazyOrm::InnerJoin, jOrders, "user_id", "id");
        LazyOrm::Joined j2(LazyOrm::CrossJoin, jFlags, "", "");
        LazyOrm::JoinMariadb jm;
        jm[LazyOrm::Primary] = jUsers;
        jm[LazyOrm::Joins] = {j1, j2};
        LazyOrm::JoinMariadb jmCopy;
        jmCopy = jm;

        std::cout << "    \"join_props_str\": " << jsonEscape(jm.propertiesToJoinedString(jUsers)) << ",\n"
                  << "    \"join_j1_str\": " << jsonEscape(jm.joinedToString(j1)) << ",\n"
                  << "    \"join_j2_str\": " << jsonEscape(jm.joinedToString(j2)) << ",\n"
                  << "    \"join_assigned_sql\": " << jsonEscape(jmCopy.queryString()) << ",\n";

        // 10f. Transactions: initializer_list ctor, cross-DBMS conversion ctor, queryStringWithoutBegining
        LazyOrm::LazyOrm tq1;
        tq1.setTableName("audit");
        tq1.setQueryType(LazyOrm::INSERT);
        tq1.setProperty("step", 1);
        LazyOrm::LazyOrm tq2;
        tq2.setTableName("audit");
        tq2.setQueryType(LazyOrm::INSERT);
        tq2.setProperty("step", 2);

        LazyOrm::TransactionMariadb txInit({tq1, tq2});
        LazyOrm::TransactionPostgre txFromMa(txInit);
        LazyOrm::LazyTransaction txGen({tq1, tq2});

        std::cout << "    \"tx_init_ma_no_begin\": " << jsonEscape(txInit.queryStringWithoutBegining()) << ",\n"
                  << "    \"tx_conv_pg_sql\": " << jsonEscape(txFromMa.queryString()) << ",\n"
                  << "    \"tx_gen_sq_no_begin\": " << jsonEscape(txGen.queryStringWithoutBegining(LazyOrm::LazyTransaction::Sqlite3)) << ",\n";

        // 10g. Result & ResultRow: schema attachment via value(outOfBounds), columnName(outOfBounds), resize(count, row), toString
        LazyOrm::Result res;
        res.setQueryState(LazyOrm::QuerySuccess);
        res.setColumnNames({"id", "name"});
        LazyOrm::ResultRow r0;
        r0.insert("id", 10);
        r0.insert("name", "Alice");
        res.push_back(r0);

        LazyOrm::ResultRow oob = res.value(99);
        oob.insert("name", "SchemaAttached");

        LazyOrm::ResultRow fillRow;
        fillRow.insert("id", 20);
        fillRow.insert("name", "Filled");
        res.resize(3, fillRow);

        std::cout << "    \"res_col_oob\": " << jsonEscape(res.columnName(99)) << ",\n"
                  << "    \"res_r0_by_idx\": " << variantToJson(res.at(0).value(1ULL)) << ",\n"
                  << "    \"res_r0_fallback\": " << variantToJson(res.at(0).value("missing", LazyOrm::DbVariant("fb"))) << ",\n"
                  << "    \"res_oob_attached_idx1\": " << variantToJson(oob.at(1ULL)) << ",\n"
                  << "    \"res_resized_str\": " << jsonEscape(res.toString()) << "\n";

        std::cout << "  },\n";
    }

    // 11. Phase 4: Type Conversion, Data Integrity & FFI Parity Reference Fixtures
    {
        std::cout << "  \"phase4\": {\n";

        // 11a. Numeric boundaries and signed/unsigned distinctions
        std::vector<std::pair<std::string, LazyOrm::DbVariant>> numCases = {
            {"i32_min", LazyOrm::DbVariant(static_cast<int>(-2147483648LL))},
            {"i32_max", LazyOrm::DbVariant(static_cast<int>(2147483647))},
            {"u32_max", LazyOrm::DbVariant(static_cast<unsigned int>(4294967295ULL))},
            {"i64_min", LazyOrm::DbVariant(static_cast<long long>(-9223372036854775807LL - 1LL))},
            {"i64_max", LazyOrm::DbVariant(static_cast<long long>(9223372036854775807LL))},
            {"u64_max", LazyOrm::DbVariant(static_cast<unsigned long long>(18446744073709551615ULL))},
            {"dbl_3_5", LazyOrm::DbVariant(3.5)}
        };
        std::cout << "    \"numeric\": {\n";
        for (size_t i = 0; i < numCases.size(); ++i) {
            const auto &[name, v] = numCases[i];
            std::cout << "      " << jsonEscape(name) << ": {"
                      << "\"variant\": " << variantToJson(v)
                      << ", \"typeName\": " << jsonEscape(v.typeName())
                      << ", \"toString\": " << jsonEscape(v.toString())
                      << ", \"toBool\": " << (v.toBool() ? "true" : "false")
                      << "}" << (i + 1 < numCases.size() ? "," : "") << "\n";
        }
        std::cout << "    },\n";

        // 11b. Blob contents and sliced-view byte ranges
        LazyOrm::BlobType sliceBlob = {
            LazyOrm::ByteType{0x00}, LazyOrm::ByteType{0x14},
            LazyOrm::ByteType{0xFF}, LazyOrm::ByteType{0x1E}
        };
        LazyOrm::BlobType emptyBlob = {};
        LazyOrm::DbVariant vSliceBlob(sliceBlob);
        LazyOrm::DbVariant vEmptyBlob(emptyBlob);
        std::cout << "    \"blobs\": {\n"
                  << "      \"slice\": {\"variant\": " << variantToJson(vSliceBlob)
                  << ", \"typeName\": " << jsonEscape(vSliceBlob.typeName())
                  << ", \"length\": " << vSliceBlob.length()
                  << ", \"empty\": " << (vSliceBlob.empty() ? "true" : "false")
                  << ", \"toBool\": " << (vSliceBlob.toBool() ? "true" : "false") << "},\n"
                  << "      \"empty\": {\"variant\": " << variantToJson(vEmptyBlob)
                  << ", \"typeName\": " << jsonEscape(vEmptyBlob.typeName())
                  << ", \"length\": " << vEmptyBlob.length()
                  << ", \"empty\": " << (vEmptyBlob.empty() ? "true" : "false")
                  << ", \"toBool\": " << (vEmptyBlob.toBool() ? "true" : "false") << "}\n"
                  << "    },\n";

        // 11c. Row key type distinctions and canonical std::map<DbVariant, DbVariant> ordering
        std::map<LazyOrm::DbVariant, LazyOrm::DbVariant> collidingRow;
        collidingRow[LazyOrm::DbVariant(static_cast<unsigned int>(1))] = LazyOrm::DbVariant("uint_one");
        collidingRow[LazyOrm::DbVariant(static_cast<int>(1))] = LazyOrm::DbVariant("int_one");
        collidingRow[LazyOrm::DbVariant(1.0)] = LazyOrm::DbVariant("double_one");
        collidingRow[LazyOrm::DbVariant(std::string("1"))] = LazyOrm::DbVariant("str_one");
        collidingRow[LazyOrm::DbVariant(true)] = LazyOrm::DbVariant("bool_true");
        collidingRow[LazyOrm::DbVariant(static_cast<int>(0))] = LazyOrm::DbVariant("int_zero");
        collidingRow[LazyOrm::DbVariant(-0.0)] = LazyOrm::DbVariant("neg_zero");

        std::cout << "    \"colliding_row\": {\n"
                  << "      \"size\": " << collidingRow.size() << ",\n"
                  << "      \"entries\": [";
        bool firstC = true;
        for (const auto &entry : collidingRow) {
            if (!firstC) std::cout << ",";
            firstC = false;
            std::cout << "{\"key\": " << variantToJson(entry.first)
                      << ", \"value\": " << variantToJson(entry.second) << "}";
        }
        std::cout << "]\n    },\n";

        // 11d. Batch round trips (including typed keys & binary/64-bit values)
        std::list<std::map<LazyOrm::DbVariant, LazyOrm::DbVariant>> batchRows;
        {
            std::map<LazyOrm::DbVariant, LazyOrm::DbVariant> r0;
            r0[LazyOrm::DbVariant(static_cast<unsigned int>(1))] = LazyOrm::DbVariant("u1");
            r0[LazyOrm::DbVariant(static_cast<int>(1))] = LazyOrm::DbVariant("i1");
            r0[LazyOrm::DbVariant(1.0)] = LazyOrm::DbVariant("d1");
            batchRows.push_back(std::move(r0));

            std::map<LazyOrm::DbVariant, LazyOrm::DbVariant> r1;
            r1[LazyOrm::DbVariant("id")] = LazyOrm::DbVariant(static_cast<long long>(9223372036854775807LL));
            r1[LazyOrm::DbVariant("bin")] = LazyOrm::DbVariant(LazyOrm::BlobType{
                LazyOrm::ByteType{0x00}, LazyOrm::ByteType{0xFF}, LazyOrm::ByteType{0x2A}
            });
            r1[LazyOrm::DbVariant("empty")] = LazyOrm::DbVariant(std::string(""));
            r1[LazyOrm::DbVariant("null_val")] = LazyOrm::DbVariant(std::monostate{});
            batchRows.push_back(std::move(r1));
        }
        std::cout << "    \"batch\": [";
        bool firstR = true;
        for (const auto &row : batchRows) {
            if (!firstR) std::cout << ",";
            firstR = false;
            std::cout << "[";
            bool firstE = true;
            for (const auto &entry : row) {
                if (!firstE) std::cout << ",";
                firstE = false;
                std::cout << "{\"key\": " << variantToJson(entry.first)
                          << ", \"value\": " << variantToJson(entry.second) << "}";
            }
            std::cout << "]";
        }
        std::cout << "],\n";

        // 11e. SQL parameter values, types, and ordering across PostgreSQL, MariaDB, SQLite
        auto populateInsert = [](LazyOrm::AbstractLazy &q) {
            q.setTableName("audit_items");
            q.setQueryType(LazyOrm::INSERT);
            q.setProperty("id", LazyOrm::DbVariant(static_cast<long long>(9223372036854775807LL)));
            q.setProperty("uid", LazyOrm::DbVariant(static_cast<unsigned long long>(18446744073709551615ULL)));
            q.setProperty("blob", LazyOrm::DbVariant(LazyOrm::BlobType{
                LazyOrm::ByteType{0x00}, LazyOrm::ByteType{0xFF}, LazyOrm::ByteType{0x2A}
            }));
            q.setProperty("empty_str", LazyOrm::DbVariant(std::string("")));
            q.setProperty("null_val", LazyOrm::DbVariant(std::monostate{}));
            q.setProperty("utf8", LazyOrm::DbVariant(std::string("سلام 🚀")));
            q.setProperty("nul_str", LazyOrm::DbVariant(std::string("a\0b", 3)));
        };

        LazyOrm::PostgreLazy pgIns;
        populateInsert(pgIns);
        auto pgPq = pgIns.buildParameterized();

        LazyOrm::MariadbLazy maIns;
        populateInsert(maIns);
        auto maPq = maIns.buildParameterized();

        LazyOrm::SqliteLazy sqIns;
        populateInsert(sqIns);
        auto sqPq = sqIns.buildParameterized();

        std::cout << "    \"sql_params\": {\n"
                  << "      \"postgres\": " << pqToJson(pgPq) << ",\n"
                  << "      \"mariadb\": " << pqToJson(maPq) << ",\n"
                  << "      \"sqlite\": " << pqToJson(sqPq) << "\n"
                  << "    }\n";

        std::cout << "  },\n";
    }

    // ------------------------------------------------------------------
    // Phase 6: Query-type parity (DELETE, INSERT_IGNORE, INSERT_UPDATE, CONTAINS, RAW_QUERY)
    // ------------------------------------------------------------------
    {
        std::cout << "  \"phase6_query_types\": {\n";

        LazyOrm::MariadbLazy del("users", LazyOrm::DELETE);
        del.setNestedWhere(LazyOrm::WhereFilter({"id", "=", static_cast<int64_t>(42)}));
        std::cout << "    \"mariadb_delete\": " << pqToJson(del.buildParameterized()) << ",\n";

        LazyOrm::PostgreLazy insIgn("users", LazyOrm::INSERT_IGNORE);
        insIgn.setProperty("id", 1);
        insIgn.setProperty("name", "Ada");
        std::cout << "    \"pg_insert_ignore\": " << pqToJson(insIgn.buildParameterized()) << ",\n";

        LazyOrm::SqliteLazy insUpd("users", LazyOrm::INSERT_UPDATE);
        insUpd.setPrimaryKey("id");
        insUpd.setProperty("id", 1);
        insUpd.setProperty("name", "Ada");
        std::cout << "    \"sqlite_insert_update\": " << pqToJson(insUpd.buildParameterized()) << ",\n";

        LazyOrm::MariadbLazy cont("users", LazyOrm::CONTAINS);
        cont.setNestedWhere(LazyOrm::WhereFilter({"email", "=", "ada@example.com"}));
        std::cout << "    \"mariadb_contains\": " << pqToJson(cont.buildParameterized()) << ",\n";

        LazyOrm::PostgreLazy raw;
        raw.setQueryType(LazyOrm::RAW_QUERY);
        raw.setTableName("SELECT * FROM logs WHERE id = 1;");
        std::cout << "    \"pg_raw_query\": " << jsonEscape(raw.queryString()) << ",\n";

        LazyOrm::SqliteLazy cnt("users", LazyOrm::COUNT);
        cnt.setCountType({"*"});
        std::cout << "    \"sqlite_count\": " << jsonEscape(cnt.queryString()) << "\n";

        std::cout << "  }\n";
    }

    std::cout << "}\n";
    return 0;
}
