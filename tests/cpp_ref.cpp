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
                  << "  }\n";
    }

    std::cout << "}\n";
    return 0;
}
