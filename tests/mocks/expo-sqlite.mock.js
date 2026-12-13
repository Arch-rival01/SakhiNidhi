// In-memory mock for expo-sqlite supporting full relational schema and queries

function parseSqlValues(str) {
  const values = [];
  let current = '';
  let inQuote = false;
  let quoteChar = '';
  let parenDepth = 0;

  for (let i = 0; i < str.length; i++) {
    const char = str[i];
    if ((char === "'" || char === '"') && (i === 0 || str[i - 1] !== '\\')) {
      if (!inQuote) {
        inQuote = true;
        quoteChar = char;
        current += char;
      } else if (quoteChar === char) {
        inQuote = false;
        current += char;
      } else {
        current += char;
      }
    } else if (!inQuote && char === '(') {
      parenDepth++;
      current += char;
    } else if (!inQuote && char === ')') {
      if (parenDepth > 0) parenDepth--;
      current += char;
    } else if (char === ',' && !inQuote && parenDepth === 0) {
      values.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  if (current.trim().length > 0) {
    values.push(current.trim());
  }
  return values;
}

function parseSqlLiteral(rawVal) {
  if (rawVal === undefined) return undefined;
  const trimmed = rawVal.trim();
  if (/^null$/i.test(trimmed)) return null;
  const isQuoted =
    (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
    (trimmed.startsWith('"') && trimmed.endsWith('"'));
  if (isQuoted && trimmed.length >= 2) {
    return trimmed.slice(1, -1);
  }
  if (trimmed !== '' && !isNaN(Number(trimmed))) {
    return Number(trimmed);
  }
  return trimmed;
}

function splitAndConditions(wherePart) {
  const conditions = [];
  let current = '';
  let inQuote = false;
  let quoteChar = '';
  let parenDepth = 0;

  for (let i = 0; i < wherePart.length; i++) {
    const ch = wherePart[i];
    if ((ch === "'" || ch === '"') && (i === 0 || wherePart[i - 1] !== '\\')) {
      if (!inQuote) {
        inQuote = true;
        quoteChar = ch;
      } else if (quoteChar === ch) {
        inQuote = false;
      }
      current += ch;
      continue;
    }
    if (!inQuote) {
      if (ch === '(') parenDepth++;
      else if (ch === ')' && parenDepth > 0) parenDepth--;

      if (parenDepth === 0) {
        const rest = wherePart.slice(i);
        const andMatch = rest.match(/^\s+and\s+/i);
        if (andMatch && current.trim().length > 0) {
          conditions.push(current.trim());
          current = '';
          i += andMatch[0].length - 1;
          continue;
        }
      }
    }
    current += ch;
  }
  if (current.trim().length > 0) {
    conditions.push(current.trim());
  }
  return conditions;
}

const BASE_COLUMNS = {
  groups: [
    'id', 'name', 'village', 'meeting_day', 'weekly_saving',
    'interest_rate', 'late_fine', 'max_loan_multiple', 'created_at', 'synced'
  ],
  members: [
    'id', 'group_id', 'name', 'guardian_name', 'phone', 'role', 'avatar_color',
    'aadhaar_number', 'pan_number', 'has_no_pan', 'bank_name', 'account_number',
    'ifsc_code', 'ckyc_number', 'ckyc_status', 'photo_doc', 'aadhaar_doc',
    'pan_doc', 'signature_doc', 'bank_passbook_doc', 'is_sachiv_verified', 'synced'
  ],
  meetings: [
    'id', 'group_id', 'meeting_number', 'date', 'total_attendance',
    'total_savings', 'total_repayments', 'status', 'synced'
  ],
  attendance: ['id', 'meeting_id', 'member_id', 'status', 'synced'],
  savings: ['id', 'meeting_id', 'member_id', 'amount', 'date', 'synced'],
  loans: [
    'id', 'group_id', 'member_id', 'principal', 'interest_rate',
    'tenure_months', 'disbursed_date', 'status', 'synced'
  ],
  repayments: [
    'id', 'loan_id', 'member_id', 'meeting_id', 'amount',
    'principal_paid', 'interest_paid', 'date', 'synced'
  ],
  audit_log: [
    'id', 'group_id', 'action', 'table_name', 'record_id',
    'details', 'timestamp', 'synced'
  ]
};

export class MockSQLiteDatabase {
  constructor(name = 'sakhinidhi.db') {
    this.name = name;
    this.schema = new Set([
      'groups',
      'members',
      'meetings',
      'attendance',
      'savings',
      'loans',
      'repayments',
      'audit_log'
    ]);
    this.columns = {};
    for (const [tbl, cols] of Object.entries(BASE_COLUMNS)) {
      this.columns[tbl] = [...cols];
    }
    this.tables = {
      groups: [],
      members: [],
      meetings: [],
      attendance: [],
      savings: [],
      loans: [],
      repayments: [],
      audit_log: []
    };
    this.autoIncrement = {
      groups: 0,
      members: 0,
      meetings: 0,
      attendance: 0,
      savings: 0,
      loans: 0,
      repayments: 0,
      audit_log: 0
    };
    this.seedDefaultData();
  }

  seedDefaultData() {
    this.tables.groups = [{
      id: 1,
      name: 'सखी मंडल, जमशेदपुर',
      village: 'सुंदरनगर, पूर्वी सिंहभूम',
      meeting_day: 'Thursday',
      weekly_saving: 100,
      interest_rate: 2.0,
      late_fine: 10,
      max_loan_multiple: 3,
      created_at: '2026-11-24 10:00:00',
      synced: 0
    }];
    this.autoIncrement.groups = 1;

    const membersList = [
      ['सीता सोरेन', 'लीडर (अध्यक्ष)', '#165A3E', '9876543210'],
      ['पार्वती मुर्मू', 'सचिव', '#E8892B', '9876543211'],
      ['सुनीता हांसदा', 'कोषाध्यक्ष', '#2563EB', '9876543212'],
      ['बहामुनी बास्के', 'सदस्य', '#7C3AED', '9876543213'],
      ['मालोती टुडू', 'सदस्य', '#059669', '9876543214'],
      ['सुमित्रा किस्कू', 'सदस्य', '#DB2777', '9876543215'],
      ['अंजली हेंब्रम', 'सदस्य', '#EA580C', '9876543216'],
      ['मीना मरांडी', 'सदस्य', '#0891B2', '9876543217'],
      ['आरती बेसरा', 'सदस्य', '#4F46E5', '9876543218'],
      ['रीता चौड़े', 'सदस्य', '#65A30D', '9876543219']
    ];

    this.tables.members = membersList.map(([name, role, color, phone], idx) => ({
      id: idx + 1,
      group_id: 1,
      name,
      guardian_name: null,
      phone,
      role,
      avatar_color: color,
      aadhaar_number: null,
      pan_number: null,
      has_no_pan: 0,
      bank_name: null,
      account_number: null,
      ifsc_code: null,
      ckyc_number: null,
      ckyc_status: 'verified',
      photo_doc: null,
      aadhaar_doc: null,
      pan_doc: null,
      signature_doc: null,
      bank_passbook_doc: null,
      is_sachiv_verified: 0,
      synced: 0
    }));
    this.autoIncrement.members = membersList.length;

    this.tables.loans = [{
      id: 1,
      group_id: 1,
      member_id: 3,
      principal: 5000,
      interest_rate: 2.0,
      tenure_months: 4,
      disbursed_date: '2026-10-25',
      status: 'active',
      synced: 0
    }];
    this.autoIncrement.loans = 1;

    this.tables.meetings = [];
    this.autoIncrement.meetings = 0;
    this.tables.attendance = [];
    this.autoIncrement.attendance = 0;
    this.tables.savings = [];
    this.autoIncrement.savings = 0;
    this.tables.repayments = [];
    this.autoIncrement.repayments = 0;
    this.tables.audit_log = [];
    this.autoIncrement.audit_log = 0;
  }

  reset(empty = false) {
    for (const key of Object.keys(this.tables)) {
      this.tables[key] = [];
      this.autoIncrement[key] = 0;
    }
    if (!empty) {
      this.seedDefaultData();
    }
  }

  _cloneTables() {
    const clone = {};
    for (const key of Object.keys(this.tables)) {
      clone[key] = this.tables[key].map(row => ({ ...row }));
    }
    return clone;
  }

  _matchesWhere(row, wherePart, params = []) {
    if (!wherePart || wherePart.trim() === '') return true;
    const cleanedWhere = wherePart.replace(/;$/, '').trim();
    const conditions = splitAndConditions(cleanedWhere);
    let paramIdx = 0;

    for (const rawCond of conditions) {
      const strippedCond = rawCond.trim().replace(/\b[a-z_]+\.(\w+)/gi, '$1');
      const trimmed = strippedCond.toLowerCase();

      // id = ?
      if (trimmed === 'id = ?' || trimmed === 'id=?') {
        const targetId = Number(params[paramIdx++]);
        if (row.id !== targetId) return false;
      }
      // id = 123
      else if (trimmed.match(/^id\s*=\s*(\d+)$/)) {
        const targetId = Number(trimmed.match(/^id\s*=\s*(\d+)$/)[1]);
        if (row.id !== targetId) return false;
      }
      // id IN (...)
      else if (trimmed.includes('id in (')) {
        const match = trimmed.match(/id\s+in\s*\(([^)]+)\)/);
        if (match) {
          const ids = match[1].split(',').map(s => {
            const v = s.trim();
            return v === '?' ? Number(params[paramIdx++]) : Number(v);
          });
          if (!ids.includes(row.id)) return false;
        }
      }
      // synced = 0 / 1 / ?
      else if (trimmed === 'synced = 0' || trimmed === 'synced=0') {
        if (row.synced !== 0) return false;
      } else if (trimmed === 'synced = 1' || trimmed === 'synced=1') {
        if (row.synced !== 1) return false;
      } else if (trimmed === 'synced = ?' || trimmed === 'synced=?') {
        if (row.synced !== Number(params[paramIdx++])) return false;
      }
      // status = 'active' / 'closed' / ?
      else if (trimmed === 'status = ?' || trimmed === 'status=?') {
        if (row.status !== String(params[paramIdx++])) return false;
      } else if (trimmed.match(/^status\s*=\s*['"]([^'"]+)['"]$/)) {
        const val = trimmed.match(/^status\s*=\s*['"]([^'"]+)['"]$/)[1];
        if (row.status !== val) return false;
      }
      // member_id = ? / \d+
      else if (trimmed === 'member_id = ?' || trimmed === 'member_id=?') {
        if (row.member_id !== Number(params[paramIdx++])) return false;
      } else if (trimmed.match(/^member_id\s*=\s*(\d+)$/)) {
        const val = Number(trimmed.match(/^member_id\s*=\s*(\d+)$/)[1]);
        if (row.member_id !== val) return false;
      }
      // meeting_id = ? / \d+
      else if (trimmed === 'meeting_id = ?' || trimmed === 'meeting_id=?') {
        if (row.meeting_id !== Number(params[paramIdx++])) return false;
      } else if (trimmed.match(/^meeting_id\s*=\s*(\d+)$/)) {
        const val = Number(trimmed.match(/^meeting_id\s*=\s*(\d+)$/)[1]);
        if (row.meeting_id !== val) return false;
      }
      // loan_id = ? / \d+
      else if (trimmed === 'loan_id = ?' || trimmed === 'loan_id=?') {
        if (row.loan_id !== Number(params[paramIdx++])) return false;
      } else if (trimmed.match(/^loan_id\s*=\s*(\d+)$/)) {
        const val = Number(trimmed.match(/^loan_id\s*=\s*(\d+)$/)[1]);
        if (row.loan_id !== val) return false;
      }
      // group_id = ? / \d+
      else if (trimmed === 'group_id = ?' || trimmed === 'group_id=?') {
        if (row.group_id !== Number(params[paramIdx++])) return false;
      } else if (trimmed.match(/^group_id\s*=\s*(\d+)$/)) {
        const val = Number(trimmed.match(/^group_id\s*=\s*(\d+)$/)[1]);
        if (row.group_id !== val) return false;
      }
      // name = '...' / name = ?
      else if (trimmed === 'name = ?' || trimmed === 'name=?') {
        if (row.name !== String(params[paramIdx++])) return false;
      } else if (trimmed.match(/^name\s*=\s*['"]([^'"]+)['"]$/)) {
        const val = strippedCond.match(/^name\s*=\s*['"]([^'"]+)['"]$/i)[1];
        if (row.name !== val) return false;
      }
      // COALESCE(<col>, <default>) = <val>
      else if (strippedCond.match(/^coalesce\(\s*(\w+)\s*,\s*([^)]+)\)\s*=\s*(.+)$/i)) {
        const m = strippedCond.match(/^coalesce\(\s*(\w+)\s*,\s*([^)]+)\)\s*=\s*(.+)$/i);
        const col = m[1].toLowerCase();
        const fallbackVal = parseSqlLiteral(m[2].trim());
        const rawRhs = m[3].trim();
        const target = rawRhs === '?' ? params[paramIdx++] : parseSqlLiteral(rawRhs);
        const actual = row[col] !== undefined && row[col] !== null ? row[col] : fallbackVal;
        if (actual !== target) return false;
      }
      // Generic: <col> IS NULL / IS NOT NULL
      else if (strippedCond.match(/^(\w+)\s+is\s+null$/i)) {
        const col = strippedCond.match(/^(\w+)\s+is\s+null$/i)[1].toLowerCase();
        if (row[col] !== null && row[col] !== undefined) return false;
      } else if (strippedCond.match(/^(\w+)\s+is\s+not\s+null$/i)) {
        const col = strippedCond.match(/^(\w+)\s+is\s+not\s+null$/i)[1].toLowerCase();
        if (row[col] === null || row[col] === undefined) return false;
      }
      // Generic: <col> IN (...)
      else if (strippedCond.match(/^(\w+)\s+in\s*\(([^)]+)\)$/i)) {
        const m = strippedCond.match(/^(\w+)\s+in\s*\(([^)]+)\)$/i);
        const col = m[1].toLowerCase();
        const items = parseSqlValues(m[2]).map(v => {
          if (v === '?') return params[paramIdx++];
          return parseSqlLiteral(v);
        });
        if (!items.some(v => v === row[col] || String(v) === String(row[col]))) {
          return false;
        }
      }
      // Generic: <col> != ? / <> ? / != 'str' / != 123
      else if (strippedCond.match(/^(\w+)\s*(?:!=|<>)\s*(.+)$/i)) {
        const m = strippedCond.match(/^(\w+)\s*(?:!=|<>)\s*(.+)$/i);
        const col = m[1].toLowerCase();
        const rawRhs = m[2].trim();
        const target = rawRhs === '?' ? params[paramIdx++] : parseSqlLiteral(rawRhs);
        if (row[col] === target) return false;
      }
      // Generic: <col> = ? / = 'str' / = 123
      else if (strippedCond.match(/^(\w+)\s*=\s*(.+)$/i)) {
        const m = strippedCond.match(/^(\w+)\s*=\s*(.+)$/i);
        const col = m[1].toLowerCase();
        const rawRhs = m[2].trim();
        const target = rawRhs === '?' ? params[paramIdx++] : parseSqlLiteral(rawRhs);
        if (row[col] !== target) return false;
      }
      // Unrecognized condition defaults to false to prevent destructive mutations
      else {
        return false;
      }
    }
    return true;
  }

  _sortRows(rows, orderClause) {
    if (!orderClause) return rows;
    const parts = orderClause.replace(/;$/, '').trim().split(',')[0].trim();
    const m = parts.match(/^(?:[a-z_]+\.)?(\w+)(?:\s+(asc|desc))?$/i);
    if (!m) return rows;
    const col = m[1].toLowerCase();
    const dir = (m[2] || 'asc').toLowerCase() === 'desc' ? -1 : 1;

    return rows.sort((a, b) => {
      const va = a[col];
      const vb = b[col];
      if (va === vb) return 0;
      if (va === null || va === undefined) return -1 * dir;
      if (vb === null || vb === undefined) return 1 * dir;
      if (typeof va === 'number' && typeof vb === 'number') {
        return (va - vb) * dir;
      }
      return String(va).localeCompare(String(vb)) * dir;
    });
  }

  async withTransactionAsync(callback) {
    const snapshot = this._cloneTables();
    const autoIncSnapshot = { ...this.autoIncrement };
    try {
      const result = await callback();
      return result;
    } catch (err) {
      this.tables = snapshot;
      this.autoIncrement = autoIncSnapshot;
      throw err;
    }
  }

  async execAsync(sql) {
    if (!sql || typeof sql !== 'string') return Promise.resolve();
    const statements = sql
      .split(';')
      .map(s => s.trim())
      .filter(s => s.length > 0);

    for (const stmt of statements) {
      const lower = stmt.toLowerCase();
      if (lower.startsWith('pragma')) {
        continue;
      }
      if (lower.startsWith('create table if not exists') || lower.startsWith('create table')) {
        const match = stmt.match(/create\s+table\s+(?:if\s+not\s+exists\s+)?(\w+)\s*(?:\((.+)\))?/is);
        if (match && match[1]) {
          const tableName = match[1].toLowerCase();
          this.schema.add(tableName);
          if (!this.tables[tableName]) {
            this.tables[tableName] = [];
            this.autoIncrement[tableName] = 0;
          }
          if (!this.columns[tableName]) {
            this.columns[tableName] = [];
          }
          if (match[2]) {
            const colDefs = parseSqlValues(match[2]);
            for (const def of colDefs) {
              if (/^(?:primary\s+key|foreign\s+key|unique|check|constraint)\b/i.test(def)) continue;
              const colMatch = def.match(/^(\w+)/);
              if (colMatch && colMatch[1]) {
                const colName = colMatch[1].toLowerCase();
                if (!this.columns[tableName].includes(colName)) {
                  this.columns[tableName].push(colName);
                }
              }
            }
          }
        }
      } else if (lower.startsWith('alter table')) {
        const addMatch = stmt.match(/alter\s+table\s+(\w+)\s+add\s+(?:column\s+)?(\w+)/i);
        if (addMatch) {
          const tableName = addMatch[1].toLowerCase();
          const colName = addMatch[2].toLowerCase();
          if (!this.columns[tableName]) {
            this.columns[tableName] = [];
          }
          if (!this.columns[tableName].includes(colName)) {
            this.columns[tableName].push(colName);
          }
          const rows = this.tables[tableName] || [];
          for (const row of rows) {
            if (!(colName in row)) {
              row[colName] = null;
            }
          }
        }
      } else if (lower.startsWith('update')) {
        // e.g. UPDATE meetings SET synced = 1 WHERE synced = 0;
        const match = stmt.match(/update\s+(\w+)\s+set\s+([^;]+)/i);
        if (match) {
          const tableName = match[1].toLowerCase();
          if (this.tables[tableName]) {
            const setClause = match[2].toLowerCase();
            if (setClause.includes('synced = 1') && setClause.includes('where synced = 0')) {
              for (const row of this.tables[tableName]) {
                if (row.synced === 0) row.synced = 1;
              }
            }
          }
        }
      } else if (lower.startsWith('insert')) {
        await this.runAsync(stmt);
      }
    }
    return Promise.resolve();
  }

  async runAsync(sql, params = []) {
    const trimmedSql = String(sql || '').trim();
    const lower = trimmedSql.toLowerCase();

    if (lower.startsWith('insert into') || lower.startsWith('insert or replace into')) {
      const isReplace = lower.startsWith('insert or replace into');
      const match = trimmedSql.match(/insert\s+(?:or\s+replace\s+)?into\s+(\w+)\s*(?:\(([^)]+)\))?\s*values\s*\((.+)\)\s*;?$/is);
      if (match) {
        const tableName = match[1].toLowerCase();
        if (!this.tables[tableName]) {
          this.tables[tableName] = [];
          this.autoIncrement[tableName] = 0;
        }
        if (!this.columns[tableName]) {
          this.columns[tableName] = [];
        }

        const newRow = {};
        if (tableName !== 'app_settings') {
          newRow.synced = 0;
        }
        if (tableName === 'members') {
          newRow.active = 1;
        }

        if (match[2]) {
          const cols = match[2].split(',').map(c => c.trim().toLowerCase());
          let paramIdx = 0;
          const valStrings = parseSqlValues(match[3]);

          for (let i = 0; i < cols.length; i++) {
            const col = cols[i];
            const rawVal = valStrings[i];
            if (!this.columns[tableName].includes(col)) {
              this.columns[tableName].push(col);
            }
            if (rawVal === '?') {
              newRow[col] = params[paramIdx++];
            } else if (rawVal !== undefined) {
              newRow[col] = parseSqlLiteral(rawVal);
            }
          }
        }

        if (isReplace) {
          const existingIdx = this.tables[tableName].findIndex((r) => {
            if (newRow.key !== undefined && r.key === newRow.key) return true;
            if (newRow.id !== undefined && r.id === newRow.id) return true;
            return false;
          });
          if (existingIdx !== -1) {
            const existing = this.tables[tableName][existingIdx];
            const merged = { ...existing, ...newRow };
            this.tables[tableName][existingIdx] = merged;
            return Promise.resolve({ lastInsertRowId: merged.id || existingIdx + 1, changes: 1 });
          }
        }

        const id = newRow.id !== undefined ? newRow.id : ++this.autoIncrement[tableName];
        if (tableName !== 'app_settings' || newRow.id !== undefined) {
          newRow.id = id;
        }
        if (id > (this.autoIncrement[tableName] || 0)) {
          this.autoIncrement[tableName] = id;
        }

        this.tables[tableName].push(newRow);
        return Promise.resolve({ lastInsertRowId: id, changes: 1 });
      }
    }

    if (lower.startsWith('update')) {
      const match = trimmedSql.match(/update\s+(\w+)\s+set\s+(.+)\s+where\s+(.+)/is);
      if (match) {
        const tableName = match[1].toLowerCase();
        const setPart = match[2];
        const wherePart = match[3].replace(/;\s*$/, '').trim();
        const rows = this.tables[tableName] || [];

        const setAssignments = parseSqlValues(setPart);
        let changes = 0;

        // Separate SET params from WHERE params
        const numSetParams = setAssignments.filter(a => /=\s*\?$/.test(a.trim())).length;
        const setParams = params.slice(0, numSetParams);
        const whereParams = params.slice(numSetParams);

        for (const row of rows) {
          if (this._matchesWhere(row, wherePart, whereParams)) {
            changes++;
            let localSetIdx = 0;
            for (const assign of setAssignments) {
              const eqIdx = assign.indexOf('=');
              if (eqIdx === -1) continue;
              const col = assign.slice(0, eqIdx).trim().toLowerCase();
              const rawVal = assign.slice(eqIdx + 1).trim();
              if (rawVal === '?') {
                row[col] = setParams[localSetIdx++];
              } else {
                row[col] = parseSqlLiteral(rawVal);
              }
            }
          }
        }
        return Promise.resolve({ changes });
      }
    }

    if (lower.startsWith('delete from')) {
      const match = trimmedSql.match(/delete\s+from\s+(\w+)(?:\s+where\s+(.+))?/is);
      if (match) {
        const tableName = match[1].toLowerCase();
        const rows = this.tables[tableName] || [];
        const initialLen = rows.length;
        if (!match[2]) {
          this.tables[tableName] = [];
          return Promise.resolve({ changes: initialLen });
        }
        const wherePart = match[2].replace(/;\s*$/, '').trim();
        this.tables[tableName] = rows.filter(r => !this._matchesWhere(r, wherePart, params));
        return Promise.resolve({ changes: initialLen - this.tables[tableName].length });
      }
    }

    return Promise.resolve({ lastInsertRowId: 1, changes: 1 });
  }

  async getAllAsync(sql, params = []) {
    const lower = sql.toLowerCase().trim();

    // PRAGMA table_info(<table>)
    const pragmaMatch = sql.match(/^pragma\s+table_info\s*\(\s*['"]?(\w+)['"]?\s*\)\s*;?$/i);
    if (pragmaMatch) {
      const tableName = pragmaMatch[1].toLowerCase();
      const cols = this.columns[tableName] || [];
      return Promise.resolve(
        cols.map((name, cid) => ({
          cid,
          name,
          type: 'TEXT',
          notnull: 0,
          dflt_value: null,
          pk: name === 'id' ? 1 : 0
        }))
      );
    }

    // Check for JOIN loans and members
    if (lower.includes('from loans') && lower.includes('join members')) {
      const loans = this.tables.loans || [];
      const members = this.tables.members || [];
      let joined = loans.map(loan => {
        const member = members.find(m => m.id === loan.member_id) || {};
        return {
          ...loan,
          borrower_name: member.name || 'सदस्य',
          avatar_color: member.avatar_color || '#165A3E',
          borrower_phone: member.phone || null
        };
      });

      const joinMatch = sql.match(/join\s+members(?:\s+\w+)?\s+on\s+[^\n;]+?(?:\s+where\s+(.+?))?(?:\s+order\s+by\s+(.+?))?(?:\s+limit\s+(\d+))?\s*;?\s*$/is);
      if (joinMatch) {
        if (joinMatch[1]) {
          joined = joined.filter(r => this._matchesWhere(r, joinMatch[1], params));
        }
        if (joinMatch[2]) {
          joined = this._sortRows(joined, joinMatch[2]);
        }
        if (joinMatch[3]) {
          joined = joined.slice(0, Number(joinMatch[3]));
        }
      }
      return Promise.resolve(joined);
    }

    // Generic table select: SELECT ... FROM <table> [WHERE ...] [ORDER BY ...] [LIMIT ...]
    const match = sql.match(
      /select\s+(?:distinct\s+)?(.+?)\s+from\s+(\w+)(?:\s+where\s+(.+?))?(?:\s+order\s+by\s+(.+?))?(?:\s+limit\s+(\d+))?\s*;?\s*$/is
    );

    if (match) {
      const tableName = match[2].toLowerCase();
      let rows = (this.tables[tableName] || []).map(r => ({ ...r }));
      const whereClause = match[3] ? match[3].trim() : null;
      const orderClause = match[4] ? match[4].trim() : null;
      const limitCount = match[5] ? Number(match[5]) : null;

      if (whereClause) {
        rows = rows.filter(r => this._matchesWhere(r, whereClause, params));
      }

      if (orderClause) {
        rows = this._sortRows(rows, orderClause);
      }

      if (limitCount !== null && !isNaN(limitCount)) {
        rows = rows.slice(0, limitCount);
      }

      return Promise.resolve(rows);
    }

    return Promise.resolve([]);
  }

  async getFirstAsync(sql, params = []) {
    const lower = sql.toLowerCase().trim();

    // SELECT COUNT(*) [as alias] FROM <table> [WHERE ...]
    const countMatch = sql.match(
      /select\s+count\(\*\)(?:\s+as\s+(\w+))?\s+from\s+(\w+)(?:\s+where\s+(.+?))?(?:\s+limit\s+\d+)?\s*;?\s*$/is
    );
    if (countMatch) {
      const alias = countMatch[1] || 'count';
      const tableName = countMatch[2].toLowerCase();
      const wherePart = countMatch[3] ? countMatch[3].trim() : null;
      let rows = this.tables[tableName] || [];
      if (wherePart) {
        rows = rows.filter(r => this._matchesWhere(r, wherePart, params));
      }
      return Promise.resolve({ [alias]: rows.length });
    }

    // SELECT [COALESCE(]SUM(col)[, 0)] [as alias] FROM <table> [WHERE ...]
    const sumMatch = sql.match(
      /select\s+(?:coalesce\(\s*)?sum\((\w+)\)(?:\s*,\s*0\s*\))?(?:\s+as\s+(\w+))?\s+from\s+(\w+)(?:\s+where\s+(.+?))?\s*;?\s*$/is
    );
    if (sumMatch) {
      const col = sumMatch[1].toLowerCase();
      const alias = sumMatch[2] || 'total';
      const tableName = sumMatch[3].toLowerCase();
      const wherePart = sumMatch[4] ? sumMatch[4].trim() : null;
      let rows = this.tables[tableName] || [];
      if (wherePart) {
        rows = rows.filter(r => this._matchesWhere(r, wherePart, params));
      }
      const total = rows.reduce((sum, r) => sum + (Number(r[col]) || 0), 0);
      return Promise.resolve({ [alias]: total });
    }

    // SELECT [COALESCE(]MAX(col)[, 0)] [as alias] FROM <table> [WHERE ...]
    const maxMatch = sql.match(
      /select\s+(coalesce\(\s*)?max\((\w+)\)(?:\s*,\s*0\s*\))?(?:\s+as\s+(\w+))?\s+from\s+(\w+)(?:\s+where\s+(.+?))?\s*;?\s*$/is
    );
    if (maxMatch) {
      const hasCoalesce = Boolean(maxMatch[1]);
      const col = maxMatch[2].toLowerCase();
      const alias = maxMatch[3] || 'max';
      const tableName = maxMatch[4].toLowerCase();
      const wherePart = maxMatch[5] ? maxMatch[5].trim() : null;
      let rows = this.tables[tableName] || [];
      if (wherePart) {
        rows = rows.filter(r => this._matchesWhere(r, wherePart, params));
      }
      if (rows.length === 0) {
        return Promise.resolve({ [alias]: hasCoalesce ? 0 : null });
      }
      const maxVal = rows.reduce((acc, r) => {
        const v = Number(r[col]);
        return isNaN(v) ? acc : Math.max(acc, v);
      }, -Infinity);
      return Promise.resolve({ [alias]: maxVal === -Infinity ? (hasCoalesce ? 0 : null) : maxVal });
    }

    // SELECT * FROM groups LIMIT 1
    if (lower.includes('from groups') && (lower.includes('limit 1') || !lower.includes('where'))) {
      return Promise.resolve(this.tables.groups[0] || null);
    }

    const all = await this.getAllAsync(sql, params);
    return Promise.resolve(all[0] || null);
  }
}

let activeInstance = null;

export function openDatabaseAsync(name = 'sakhinidhi.db') {
  if (!activeInstance || activeInstance.name !== name) {
    activeInstance = new MockSQLiteDatabase(name);
  }
  return Promise.resolve(activeInstance);
}

export function getMockDatabaseInstance() {
  if (!activeInstance) {
    activeInstance = new MockSQLiteDatabase('sakhinidhi.db');
  }
  return activeInstance;
}

export function resetMockDatabase(empty = false) {
  if (activeInstance) {
    activeInstance.reset(empty);
  }
}

export default {
  MockSQLiteDatabase,
  openDatabaseAsync,
  getMockDatabaseInstance,
  resetMockDatabase
};
