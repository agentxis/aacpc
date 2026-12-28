## MODIFIED Requirements

### Requirement: SEA 二进制中的 SQLite 原生模块

AACPC SHALL 在 npm 构建中把 @prisma/client、@prisma/adapter-better-sqlite3 与 better-sqlite3 外置为运行时依赖，并在 aacpc 包中声明这些依赖。Node SEA 单文件二进制 SHALL 把当前目标平台的 better-sqlite3 预编译 .node 作为 SEA asset（键 better_sqlite3.node）内嵌；运行时 SHALL 将 asset 原子解压到 <dataDir>/native/better_sqlite3-13.2.0-<platform>-<arch>.node（目录 0700、文件 0600），通过 process.dlopen 加载 addon 对象并作为 better-sqlite3 的 nativeBinding 传给 Prisma SQLite 适配器，不得依赖运行目录外的 node_modules。

#### Scenario: npm 构建外置原生依赖

- **WHEN** 构建 aacpc 的 npm 产物
- **THEN** @prisma/client、@prisma/adapter-better-sqlite3 与 better-sqlite3 保持 external 并由 aacpc 依赖声明提供
- **AND** 常规运行时通过 PrismaBetterSqlite3 适配器使用 better-sqlite3 自带 prebuild

#### Scenario: SEA 二进制启动

- **WHEN** 用户在无 node_modules 的环境运行单文件 aacpc 并访问 /api/health
- **THEN** 二进制从内嵌 asset 解压原生模块并成功打开 aacpc.db
- **AND** 服务返回 ok 与版本信息

#### Scenario: 原生模块解压可复用

- **WHEN** 二进制多次启动且目标 native 文件已存在且大小一致
- **THEN** 系统复用已有文件并保持 0600 权限
