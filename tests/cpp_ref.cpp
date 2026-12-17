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
        return "{\"kind\":\"int\",\"value\":" + std::to_string(v.toLongLong()) + "}";
    }
    if (std::holds_alternative<LazyOrm::UnsignedIntegerVariant>(v)) {
        return "{\"kind\":\"uint\",\"value\":" + std::to_string(v.toULongLong()) + "}";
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

    // 2. PostgreLazy INSERT with int64, blob, null, string
    {
        LazyOrm::PostgreLazy q("users", LazyOrm::INSERT);
        q.setProperty("id", int64_t(9007199254740993LL));
        q.setProperty("name", "Alice");
        q.setProperty("bio", LazyOrm::DbVariant{});
        q.setProperty("payload", LazyOrm::BlobType{std::byte{0xde}, std::byte{0xad}, std::byte{0xbe}, std::byte{0xef}});

        std::cout << "  \"postgres_insert\": {\n"
                  << "    \"sql\": " << jsonEscape(q.queryString()) << ",\n"
                  << "    \"pq\": " << pqToJson(q.buildParameterized()) << "\n"
                  << "  },\n";
    }

    // 3. SqliteLazy UPDATE with WHERE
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

    // 4. MariadbLazy BULK_INSERT and BULK_UPDATE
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

    // 5. JoinMariadb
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

    // 6. Transactions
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

    // 7. RawQuery scan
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
