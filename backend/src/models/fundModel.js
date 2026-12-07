const pool = require('../config/db');

// ─── FONDO (configuración del saldo total) ────────────────────────────────────

const getFund = async () => {
    const { rows: srcRows } = await pool.query(`
        SELECT COALESCE(SUM(total_amount), 0) as total_amount FROM fund_sources
    `);
    if (srcRows[0] && parseFloat(srcRows[0].total_amount) > 0) {
        return { id: 1, total_amount: srcRows[0].total_amount, description: '' };
    }
    const { rows } = await pool.query(`
        SELECT * FROM construction_fund LIMIT 1
    `);
    return rows[0] || null;
};

const upsertFund = async ({ total_amount, description }) => {
    const { rows } = await pool.query(`
        INSERT INTO construction_fund (id, total_amount, description, updated_at)
        VALUES (1, $1, $2, CURRENT_TIMESTAMP)
        ON CONFLICT (id) DO UPDATE 
            SET total_amount = EXCLUDED.total_amount,
                description = EXCLUDED.description,
                updated_at = CURRENT_TIMESTAMP
        RETURNING *
    `, [total_amount, description]);
    return rows[0];
};

// ─── CATEGORÍAS ───────────────────────────────────────────────────────────────

const findAllCategories = async () => {
    const { rows } = await pool.query(`
        SELECT * FROM fund_categories ORDER BY name ASC
    `);
    return rows;
};

const createCategory = async ({ name, color }) => {
    const { rows } = await pool.query(
        `INSERT INTO fund_categories (name, color) VALUES ($1, $2) RETURNING *`,
        [name, color || '#00FF66']
    );
    return rows[0];
};

const updateCategory = async (id, { name, color }) => {
    const result = await pool.query(
        `UPDATE fund_categories SET name = $1, color = $2 WHERE id = $3`,
        [name, color, id]
    );
    return result.rowCount;
};

const deleteCategory = async (id) => {
    const result = await pool.query('DELETE FROM fund_categories WHERE id = $1', [id]);
    return result.rowCount;
};

// ─── FUENTES / PRÉSTAMOS ──────────────────────────────────────────────────────

const findAllSources = async () => {
    const { rows } = await pool.query(`
        SELECT
            fs.*,
            COALESCE(SUM(fm.amount), 0) as spent
        FROM fund_sources fs
        LEFT JOIN fund_movements fm ON fm.source_id = fs.id
        GROUP BY fs.id
        ORDER BY fs.id ASC
    `);
    return rows;
};

const createSource = async ({ name, total_amount, description }) => {
    const { rows } = await pool.query(
        `INSERT INTO fund_sources (name, total_amount, description)
         VALUES ($1, $2, $3) RETURNING *`,
        [name, total_amount || 0, description || '']
    );
    return rows[0];
};

const updateSource = async (id, { name, total_amount, description }) => {
    const result = await pool.query(
        `UPDATE fund_sources
         SET name = $1, total_amount = $2, description = $3, updated_at = CURRENT_TIMESTAMP
         WHERE id = $4`,
        [name, total_amount || 0, description || '', id]
    );
    return result.rowCount;
};

const deleteSource = async (id) => {
    const result = await pool.query('DELETE FROM fund_sources WHERE id = $1', [id]);
    return result.rowCount;
};

// ─── MOVIMIENTOS (gastos del fondo) ──────────────────────────────────────────

const findAllMovements = async () => {
    const { rows } = await pool.query(`
        SELECT 
            fm.*,
            fc.name as category_name,
            fc.color as category_color,
            fs.name as source_name,
            u.name as created_by_name
        FROM fund_movements fm
        LEFT JOIN fund_categories fc ON fm.category_id = fc.id
        LEFT JOIN fund_sources fs ON fm.source_id = fs.id
        LEFT JOIN users u ON fm.created_by_user_id = u.id
        ORDER BY fm.date DESC, fm.created_at DESC
    `);
    return rows;
};

const createMovement = async ({ amount, description, date, category_id, source_id, created_by_user_id }) => {
    const { rows } = await pool.query(
        `INSERT INTO fund_movements (amount, description, date, category_id, source_id, created_by_user_id)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [amount, description, date, category_id || null, source_id || null, created_by_user_id]
    );
    return rows[0].id;
};

const updateMovement = async (id, { amount, description, date, category_id, source_id }) => {
    const result = await pool.query(
        `UPDATE fund_movements
         SET amount = $1, description = $2, date = $3, category_id = $4, source_id = $5, updated_at = CURRENT_TIMESTAMP
         WHERE id = $6`,
        [amount, description, date, category_id || null, source_id || null, id]
    );
    return result.rowCount;
};

const deleteMovement = async (id) => {
    const result = await pool.query('DELETE FROM fund_movements WHERE id = $1', [id]);
    return result.rowCount;
};

module.exports = {
    getFund,
    upsertFund,
    findAllSources,
    createSource,
    updateSource,
    deleteSource,
    findAllCategories,
    createCategory,
    updateCategory,
    deleteCategory,
    findAllMovements,
    createMovement,
    updateMovement,
    deleteMovement,
};
