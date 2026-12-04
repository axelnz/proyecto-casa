<script setup>
import SortHeader from '../components/SortHeader.vue';
import { useTableSort } from '../composables/useTableSort';
import { ref, onMounted, computed, watch } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { useAuthStore } from '../stores/authStore';
import api from '../api/axios';
import { formatCurrency, normalizeMoney } from '../utils/formatters';
import ConfirmModal from '../components/ConfirmModal.vue';
import ActionButton from '../components/ActionButton.vue';
import MoneyInput from '../components/MoneyInput.vue';
import { exportExpensesToExcel } from '../utils/excelExport';

const authStore = useAuthStore();
const router = useRouter();
const route = useRoute();
const dashboardData = ref(null);
const expensesList = ref([]);
const usersData = ref([]);
const loading = ref(true);
const error = ref(null);
const isPeriodNotOpened = ref(false);
const conceptsList = ref([]);
const showNewConceptForm = ref(false);
const newConceptName = ref('');
const creatingConcept = ref(false);
const editingConceptId = ref(null);
const editConceptName = ref('');
const isEditingConcept = ref(false);
const showConfirmModal = ref(false);
const conceptToDeactivate = ref(null);

// Menú mobile y Modal de Períodos
const showMobileMenu = ref(false);
const showMonthsModal = ref(false);
const monthsList = ref([]);
const loadingMonths = ref(false);
const openingMonth = ref(false);

// Modal eliminar gasto
const showDeleteExpenseModal = ref(false);
const expenseToDelete = ref(null);

// Modal de Alerta
const alertModal = ref({ show: false, title: '', message: '' });

// Controles Rango de Fecha: Inicializa desde Query o Mes Actual
const selectedMonth = ref(route.query.month ? Number(route.query.month) : new Date().getMonth() + 1);
const selectedYear = ref(route.query.year ? Number(route.query.year) : new Date().getFullYear());

// Escuchar cambios en la URL para actualizar el dashboard si navegamos por períodos
watch(() => route.query, (newQuery) => {
  if (newQuery.month) selectedMonth.value = Number(newQuery.month);
  if (newQuery.year) selectedYear.value = Number(newQuery.year);
  loadDashboard();
}, { deep: true });

// Helper para obtener fecha local en formato YYYY-MM-DDTHH:mm para inputs
const getLocalISOString = (date = new Date()) => {
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
};

// Variables Modal de Gastos (Crear / Editar)
const showExpenseModal = ref(false);
const isEditingExpense = ref(false);
const editingExpenseId = ref(null);
const submittingExpense = ref(false);
const expenseForm = ref({ 
  amount: '', 
  description: '', 
  date: getLocalISOString(), 
  assigned_to_user_id: authStore.currentUser?.id,
  concept_id: null
});

const loadDashboard = async () => {
  loading.value = true;
  error.value = null;
  isPeriodNotOpened.value = false;
  showMobileMenu.value = false;
  try {
    const [dashRes, expRes, usersRes, conceptsRes] = await Promise.all([
      api.get(`/months/dashboard?month=${selectedMonth.value}&year=${selectedYear.value}`),
      api.get(`/expenses?month=${selectedMonth.value}&year=${selectedYear.value}`),
      api.get('/users'),
      api.get('/concepts')
    ]);
    dashboardData.value = dashRes.data;
    expensesList.value = expRes.data;
    usersData.value = usersRes.data.filter(u => u.is_active);
    conceptsList.value = conceptsRes.data;
  } catch (err) {
    if (err.response && err.response.status === 404) {
      error.value = 'El período seleccionado aún no ha sido aperturado en la Base de Datos.';
      isPeriodNotOpened.value = true;
    } else {
      error.value = 'No se pudo cargar la información del servidor.';
    }
    dashboardData.value = null;
    expensesList.value = [];
  } finally {
    loading.value = false;
  }
};

const computedMembers = computed(() => {
  if (!dashboardData.value || !usersData.value) return [];
  
  return usersData.value.map(user => {
    const progressObj = dashboardData.value.progreso_integrantes.find(p => Number(p.assigned_to_user_id) === Number(user.id));
    const gastado = progressObj ? Math.abs(parseFloat(progressObj.accumulated)) : 0;
    const baseMeta = parseFloat(user.default_contribution);
    const leFalta = baseMeta - gastado;
    const percentage = baseMeta > 0 ? (gastado / baseMeta) * 100 : 0;
    
    return {
      assigned_to_user_id: user.id,
      name: user.name,
      expected_contribution: baseMeta,
      accumulated: gastado,
      remaining: leFalta,
      progress_percentage: percentage
    };
  });
});

const computedTotalBudget = computed(() => {
  if (!usersData.value) return 0;
  return usersData.value.reduce((sum, user) => sum + parseFloat(user.default_contribution), 0);
});

const computedTotalExpenses = computed(() => {
  if (!computedMembers.value) return 0;
  return computedMembers.value.reduce((sum, mem) => sum + mem.accumulated, 0);
});

const computedRemainingOverall = computed(() => {
  return computedTotalBudget.value - computedTotalExpenses.value;
});

const jumpToPrevious = () => {
  if (selectedMonth.value === 1) { selectedMonth.value = 12; selectedYear.value--; }
  else { selectedMonth.value--; }
  loadDashboard();
};

const jumpToNext = () => {
  if (selectedMonth.value === 12) { selectedMonth.value = 1; selectedYear.value++; }
  else { selectedMonth.value++; }
  loadDashboard();
};

onMounted(() => {
  loadDashboard();
});

const periodDateMin = computed(() => {
  const m = String(selectedMonth.value).padStart(2, '0');
  return `${selectedYear.value}-${m}-01T00:00`;
});

const periodDateMax = computed(() => {
  const m = String(selectedMonth.value).padStart(2, '0');
  const lastDay = new Date(selectedYear.value, selectedMonth.value, 0).getDate();
  return `${selectedYear.value}-${m}-${String(lastDay).padStart(2, '0')}T23:59`;
});

const getDefaultDateForPeriod = () => {
  const now = new Date();
  const lastDay = new Date(selectedYear.value, selectedMonth.value, 0).getDate();
  const day = String(Math.min(now.getDate(), lastDay)).padStart(2, '0');
  const month = String(selectedMonth.value).padStart(2, '0');
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  return `${selectedYear.value}-${month}-${day}T${hours}:${minutes}`;
};

// Gastos Action
const openExpenseModal = () => {
  isEditingExpense.value = false;
  editingExpenseId.value = null;
  expenseForm.value = { 
    amount: '', 
    description: '', 
    date: getDefaultDateForPeriod(), 
    assigned_to_user_id: authStore.currentUser?.id,
    concept_id: null
  };
  showExpenseModal.value = true;
  showNewConceptForm.value = false;
  isEditingConcept.value = false;
};

const openEditExpenseModal = (expense) => {
  isEditingExpense.value = true;
  editingExpenseId.value = expense.id;
  expenseForm.value = {
    amount: Math.abs(expense.amount),
    description: expense.description,
    date: expense.date.replace(' ', 'T').slice(0, 16),
    assigned_to_user_id: expense.assigned_to_user_id,
    concept_id: expense.concept_id
  };
  showExpenseModal.value = true;
  showNewConceptForm.value = false;
  isEditingConcept.value = false;
};

const canEditExpense = (expense) => {
  return authStore.isAdmin || expense.created_by_user_id === authStore.currentUser?.id;
};

const confirmDeleteExpense = (expense) => {
  expenseToDelete.value = expense;
  showDeleteExpenseModal.value = true;
};

const handleDeleteExpense = async () => {
  if (!expenseToDelete.value) return;
  try {
    await api.delete(`/expenses/${expenseToDelete.value.id}`);
    showDeleteExpenseModal.value = false;
    expenseToDelete.value = null;
    loadDashboard();
  } catch (err) {
    showDeleteExpenseModal.value = false;
    alertModal.value = {
      show: true,
      title: 'Error',
      message: err.response?.data?.error || 'No se pudo eliminar el gasto.'
    };
  }
};

const saveExpense = async () => {
  if (expenseForm.value.date < periodDateMin.value || expenseForm.value.date > periodDateMax.value) {
    alertModal.value = {
      show: true,
      title: 'Fecha inválida',
      message: `La fecha del ticket debe pertenecer al período ${selectedMonth.value} / ${selectedYear.value}.`
    };
    return;
  }
  submittingExpense.value = true;
  try {
    if (isEditingExpense.value && editingExpenseId.value) {
      await api.put(`/expenses/${editingExpenseId.value}`, {
        amount: normalizeMoney(expenseForm.value.amount),
        description: expenseForm.value.description,
        date: expenseForm.value.date.replace('T', ' '),
        assigned_to_user_id: expenseForm.value.assigned_to_user_id,
        concept_id: expenseForm.value.concept_id
      });
    } else {
      await api.post('/expenses', {
        amount: normalizeMoney(expenseForm.value.amount),
        description: expenseForm.value.description,
        date: expenseForm.value.date.replace('T', ' '),
        assigned_to_user_id: expenseForm.value.assigned_to_user_id,
        month: selectedMonth.value,
        year: selectedYear.value,
        concept_id: expenseForm.value.concept_id
      });
    }
    showExpenseModal.value = false;
    loadDashboard();
  } catch (err) {
    alertModal.value = { 
        show: true, 
        title: isEditingExpense.value ? 'Error al actualizar' : 'Error al registrar', 
        message: err.response?.data?.error || 'No se pudo guardar el gasto.' 
    };
  } finally {
    submittingExpense.value = false;
  }
};

const handleCreateConcept = async () => {
  if (!newConceptName.value.trim()) return;
  creatingConcept.value = true;
  try {
    const { data } = await api.post('/concepts', { name: newConceptName.value });
    conceptsList.value.push(data);
    // Ordenar alfabéticamente
    conceptsList.value.sort((a, b) => a.name.localeCompare(b.name));
    // Auto-seleccionar
    expenseForm.value.concept_id = data.id;
    newConceptName.value = '';
    showNewConceptForm.value = false;
  } catch (err) {
    alertModal.value = { 
        show: true, 
        title: 'Error', 
        message: err.response?.data?.error || 'No se pudo crear el concepto.' 
    };
  } finally {
    creatingConcept.value = false;
  }
};

const handleUpdateConcept = async () => {
  if (!editConceptName.value.trim() || !editingConceptId.value) return;
  creatingConcept.value = true;
  try {
    const { data } = await api.put(`/concepts/${editingConceptId.value}`, { name: editConceptName.value });
    const idx = conceptsList.value.findIndex(c => c.id === data.id);
    if (idx !== -1) conceptsList.value[idx] = data;
    conceptsList.value.sort((a, b) => a.name.localeCompare(b.name));
    isEditingConcept.value = false;
  } catch (err) {
    alertModal.value = { show: true, title: 'Error', message: err.response?.data?.error || 'No se pudo actualizar.' };
  } finally {
    creatingConcept.value = false;
  }
};

const handleDeleteConcept = async (id) => {
  try {
    await api.delete(`/concepts/${id}`);
    conceptsList.value = conceptsList.value.filter(c => c.id !== id);
    if (expenseForm.value.concept_id === id) expenseForm.value.concept_id = null;
    showConfirmModal.value = false;
  } catch (err) {
    alertModal.value = { show: true, title: 'Error', message: 'No se pudo eliminar de la base de datos.' };
  }
};

const startEditConcept = () => {
  const concept = conceptsList.value.find(c => c.id === expenseForm.value.concept_id);
  if (concept) {
    editingConceptId.value = concept.id;
    editConceptName.value = concept.name;
    isEditingConcept.value = true;
    showNewConceptForm.value = false;
  }
};

const handleExportExcel = () => {
  showMobileMenu.value = false;
  const fileName = `gastos_${selectedYear.value}_${String(selectedMonth.value).padStart(2, '0')}.xlsx`;
  exportExpensesToExcel(expensesList.value, fileName);
};

const formatShortDate = (dateStr) => {
  const parts = dateStr.split(' ')[0].split('-');
  return `${parts[2]}/${parts[1]}`;
};

const openMonthsModal = async () => {
  showMonthsModal.value = true;
  loadingMonths.value = true;
  try {
    const { data } = await api.get('/months');
    monthsList.value = data;
  } catch (err) {
    alertModal.value = { show: true, title: 'Error', message: 'No se pudieron cargar los períodos.' };
  } finally {
    loadingMonths.value = false;
  }
};

const selectPeriod = (m) => {
  selectedMonth.value = m.month;
  selectedYear.value = m.year;
  showMonthsModal.value = false;
  loadDashboard();
};

const toggleMonthStatus = async (m) => {
  if (!authStore.isAdmin) return;
  const newStatus = m.status === 'open' ? 'closed' : 'open';
  try {
    await api.put(`/months/${m.id}/status`, { status: newStatus });
    m.status = newStatus;
    if (m.month === selectedMonth.value && m.year === selectedYear.value) {
      loadDashboard();
    }
  } catch (err) {
    alertModal.value = { show: true, title: 'Error', message: 'No se pudo cambiar el estado del período.' };
  }
};

const handleOpenCurrentMonth = async () => {
  if (!authStore.isAdmin) return;
  openingMonth.value = true;
  try {
    await api.post('/months', {
      month: selectedMonth.value,
      year: selectedYear.value,
      copyFromPreviousId: null
    });
    await loadDashboard();
  } catch (err) {
    alertModal.value = {
      show: true,
      title: 'Error al abrir período',
      message: err.response?.data?.error || 'No se pudo aperturar el período.'
    };
  } finally {
    openingMonth.value = false;
  }
};
const { sort, toggleSort, sortedRows } = useTableSort(() => expensesList.value || [], {
  date: { type: 'date' },
  amount: { type: 'number', value: row => Math.abs(Number(row.amount)) }
});
</script>

<template>
  <div class="dashboard-view">
    <!-- Header Mes Selector -->
    <div class="header-navigator">
      <div class="month-controls">
        <button @click="jumpToPrevious" class="btn-arrow" aria-label="Período anterior">&larr;</button>
        <button @click="openMonthsModal" class="period-selector-btn" title="Elegir período">
          <span>Período {{ selectedMonth }} / {{ selectedYear }}</span>
          <span class="chevron">▾</span>
        </button>
        <button @click="jumpToNext" class="btn-arrow" aria-label="Período siguiente">&rarr;</button>
      </div>
      
      <!-- Acciones Desktop -->
      <div class="header-actions-group desktop-actions">
        <ActionButton 
          label="Exportar Excel" 
          icon="📤" 
          @click="handleExportExcel" 
          :disabled="!expensesList.length"
        />
        <ActionButton 
          label="Importar Excel" 
          icon="📥" 
          @click="$router.push('/import')" 
        />
        <ActionButton 
          label="Conceptos" 
          icon="⚙️" 
          @click="$router.push('/concepts')" 
        />
        <ActionButton 
          v-if="dashboardData?.resumen_general?.status === 'open'" 
          label="Registrar" 
          icon="+" 
          type="primary" 
          @click="openExpenseModal" 
        />
      </div>

      <!-- Menú compacto Mobile -->
      <div class="mobile-actions-wrapper">
        <button @click="showMobileMenu = !showMobileMenu" class="btn-more-mobile" aria-label="Más acciones">
          ⋯
        </button>
        <div v-if="showMobileMenu" class="mobile-dropdown-backdrop" @click="showMobileMenu = false"></div>
        <div v-if="showMobileMenu" class="mobile-dropdown">
          <button @click="handleExportExcel" :disabled="!expensesList.length" class="dropdown-item">
            <span>📤</span> Exportar Excel
          </button>
          <button @click="showMobileMenu = false; $router.push('/import')" class="dropdown-item">
            <span>📥</span> Importar Excel
          </button>
          <button @click="showMobileMenu = false; $router.push('/concepts')" class="dropdown-item">
            <span>⚙️</span> Conceptos
          </button>
        </div>
      </div>
    </div>

    <!-- Error State -->
    <div v-if="error" class="empty-state">
      <h3>{{ error }}</h3>
      <p>Asegúrate de cambiar a una fecha válida usando las flechas de navegación.</p>
      <div v-if="isPeriodNotOpened && authStore.isAdmin" class="open-period-cta">
        <ActionButton
          :label="`Abrir Período ${selectedMonth} / ${selectedYear}`"
          icon="+"
          type="primary"
          :loading="openingMonth"
          @click="handleOpenCurrentMonth"
        />
      </div>
    </div>

    <div v-else-if="loading" class="loading-state">
      <div class="spinner"></div>
      <p>Sincronizando finanzas familiares...</p>
    </div>

    <!-- Contenido Dashboard -->
    <div v-else-if="dashboardData" class="dashboard-content">
      
      <!-- 1. Tickets del Mes -->
      <section class="recent-movements">
        <!-- Vista Tabla Desktop -->
        <div class="table-container desktop-only-table">
          <table class="data-table">
            <thead>
              <tr>
                <SortHeader column="date" label="Fecha" :sort="sort" @sort="toggleSort" />
                <SortHeader column="concept_name" label="Concepto" :sort="sort" @sort="toggleSort" />
                <SortHeader column="description" label="Descripción" :sort="sort" @sort="toggleSort" />
                <SortHeader column="amount" label="Monto" :sort="sort" @sort="toggleSort" />
                <SortHeader column="created_by_name" label="Cargado por" :sort="sort" @sort="toggleSort" />
                <SortHeader column="assigned_to_name" label="A cuenta de" :sort="sort" @sort="toggleSort" />
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="gasto in sortedRows" :key="gasto.id">
                <td>{{ gasto.date.split(' ')[0].split('-').reverse().join('/') }}</td>
                <td>
                  <span v-if="gasto.concept_name" class="concept-tag">{{ gasto.concept_name }}</span>
                  <span v-else class="muted">-</span>
                </td>
                <td class="font-bold cell-description">{{ gasto.description }}</td>
                <td class="text-emerald font-bold cell-amount">${{ formatCurrency(Math.abs(gasto.amount)) }}</td>
                <td>{{ gasto.created_by_name }}</td>
                <td>{{ gasto.assigned_to_name }}</td>
                <td>
                  <div class="action-buttons" v-if="canEditExpense(gasto)">
                    <button @click="openEditExpenseModal(gasto)" class="btn-icon" title="Editar">✏️</button>
                    <button @click="confirmDeleteExpense(gasto)" class="btn-icon btn-del" title="Eliminar">🗑️</button>
                  </div>
                  <span v-else class="muted">-</span>
                </td>
              </tr>
              <tr v-if="expensesList.length === 0">
                <td colspan="7" style="text-align: center; color: #777;">No se registraron gastos en este periodo fiscal.</td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Vista Compacta Mobile -->
        <div class="mobile-tickets-list">
          <div v-if="expensesList.length === 0" class="mobile-empty-tickets">
            No se registraron gastos en este período.
          </div>
          <div v-for="gasto in expensesList" :key="'m-' + gasto.id" class="ticket-row-card">
            <div class="ticket-line-top">
              <div class="ticket-main-info">
                <span class="t-date">{{ formatShortDate(gasto.date) }}</span>
                <span v-if="gasto.concept_name" class="concept-tag t-concept">{{ gasto.concept_name }}</span>
                <span class="t-desc">"{{ gasto.description }}"</span>
              </div>
              <span class="t-amount">${{ formatCurrency(Math.abs(gasto.amount)) }}</span>
            </div>
            <div class="ticket-line-bottom">
              <span class="t-meta">
                Cargó: <b>{{ gasto.created_by_name }}</b> · A cta: <b>{{ gasto.assigned_to_name }}</b>
              </span>
              <div class="t-actions" v-if="canEditExpense(gasto)">
                <button @click="openEditExpenseModal(gasto)" class="btn-icon-sm" aria-label="Editar">✏️</button>
                <button @click="confirmDeleteExpense(gasto)" class="btn-icon-sm btn-del" aria-label="Eliminar">🗑️</button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- 2. Miembros / Tarjetas de Progreso -->
      <section class="members-progress">
        <div class="section-title"><h3>Aporte por Familiar</h3></div>
        
        <div class="member-grid">
          <div v-for="miembro in computedMembers" :key="miembro.assigned_to_user_id" class="member-card">
            
            <div class="member-header">
              <div class="m-avatar">{{ miembro.name.charAt(0).toUpperCase() }}</div>
              <div class="m-info">
                <h4>{{ miembro.name }}</h4>
                <p class="m-target">Base/Meta: <b>${{ formatCurrency(miembro.expected_contribution) }}</b></p>
              </div>
            </div>

            <div class="progress-bar-container">
              <div class="progress-bar-fill" :class="{ 'over-budget': miembro.progress_percentage > 100 }" :style="{ width: Math.min(miembro.progress_percentage, 100) + '%' }"></div>
            </div>
            
            <div class="m-footer">
              <div class="m-stat">
                <span class="muted">Gastó</span>
                <span class="val">$ {{ formatCurrency(miembro.accumulated) }}</span>
              </div>
              <div class="m-stat rt">
                <span class="muted">Le falta</span>
                <span :class="['val', miembro.remaining >= 0 ? 'warn' : 'exito']">$ {{ formatCurrency(miembro.remaining) }}</span>
              </div>
            </div>

          </div>
        </div>
      </section>

      <!-- 3. Resumen General (abajo de todo) -->
      <section class="summary-cards">
        <div class="card bg-dark">
          <p class="label">Presupuesto Hogar</p>
          <h3>${{ formatCurrency(computedTotalBudget) }}</h3>
        </div>
        <div class="card bg-dark">
          <p class="label">Gastado a la Fecha</p>
          <h3>${{ formatCurrency(computedTotalExpenses) }}</h3>
        </div>
        <div class="card" :class="computedRemainingOverall >= 0 ? 'bg-success' : 'bg-danger'">
          <p class="label">Saldo Restante o Exceso</p>
          <h3>${{ computedRemainingOverall >= 0 ? formatCurrency(computedRemainingOverall) : formatCurrency(Math.abs(computedRemainingOverall)) + ' (Excedido)' }}</h3>
        </div>
      </section>
    </div>

    <!-- BOTÓN FLOTANTE MOBILE (+) -->
    <button
      v-if="dashboardData?.resumen_general?.status === 'open'"
      class="fab-register"
      @click="openExpenseModal"
      aria-label="Registrar gasto"
      title="Registrar gasto"
    >
      +
    </button>

    <!-- MODAL "REGISTRAR / EDITAR GASTO" -->
    <div v-if="showExpenseModal" class="modal-backdrop">
      <div class="modal-content">
        <h3>{{ isEditingExpense ? 'Editar Gasto' : 'Registrar un Nuevo Gasto' }}</h3>
        <p class="modal-sub">Período: {{ selectedMonth }} / {{ selectedYear }}</p>
        
        <form @submit.prevent="saveExpense">
          <div class="form-grid">
            <!-- 1. Monto -->
            <div class="form-group big-input">
              <label>Monto</label>
              <MoneyInput v-model="expenseForm.amount" required autofocus />
            </div>

            <!-- 2. Concepto -->
            <div class="form-group">
              <label>Concepto (Clasificación)</label>
              <div class="concept-input-group">
                <select v-model="expenseForm.concept_id">
                  <option :value="null">Seleccionar concepto...</option>
                  <option v-for="concept in conceptsList" :key="concept.id" :value="concept.id">
                    {{ concept.name }}
                  </option>
                </select>
                <button type="button" class="btn-plus" @click="showNewConceptForm = !showNewConceptForm; isEditingConcept = false" title="Nuevo Concepto">
                  {{ showNewConceptForm ? '✕' : '+' }}
                </button>
                <button v-if="expenseForm.concept_id" type="button" class="btn-plus btn-edit" @click="startEditConcept" title="Editar seleccionado">
                  ✏️
                </button>
                <button v-if="expenseForm.concept_id" type="button" class="btn-plus btn-danger-soft" @click="conceptToDeactivate = expenseForm.concept_id; showConfirmModal = true" title="Eliminar seleccionado">
                  🗑️
                </button>
              </div>
              
              <!-- Mini Form para nuevo concepto -->
              <div v-if="showNewConceptForm" class="new-concept-mini-form animate-in">
                <input v-model="newConceptName" type="text" placeholder="Nombre del nuevo concepto..." @keyup.enter="handleCreateConcept" />
                <button type="button" class="btn btn-primary btn-sm" @click="handleCreateConcept" :disabled="creatingConcept || !newConceptName.trim()">
                  Añadir
                </button>
              </div>

              <!-- Mini Form para editar concepto -->
              <div v-if="isEditingConcept" class="new-concept-mini-form animate-in editing">
                <input v-model="editConceptName" type="text" placeholder="Renombrar concepto..." @keyup.enter="handleUpdateConcept" />
                <div class="mini-actions">
                  <button type="button" class="btn btn-primary btn-sm" @click="handleUpdateConcept" :disabled="creatingConcept || !editConceptName.trim()">
                    Guardar
                  </button>
                  <button type="button" class="btn btn-secondary btn-sm" @click="isEditingConcept = false">
                    ✕
                  </button>
                </div>
              </div>
            </div>

            <!-- 3. Descripción -->
            <div class="form-group">
              <label>Descripción / Detalle del gasto</label>
              <input v-model="expenseForm.description" type="text" placeholder="Ej: Compra Carnicería, Supermercado..." required />
            </div>

            <!-- 4. Fecha -->
            <div class="form-group">
              <label>Fecha del Ticket</label>
              <input v-model="expenseForm.date" type="datetime-local" :min="periodDateMin" :max="periodDateMax" required />
            </div>

            <!-- 5. Responsable -->
            <div class="form-group" v-if="dashboardData">
              <label>¿A nombre de quién se contabiliza?</label>
              <select v-model="expenseForm.assigned_to_user_id" required>
                <option v-for="member in computedMembers" :key="member.assigned_to_user_id" :value="member.assigned_to_user_id">
                  {{ member.name }}
                </option>
              </select>
            </div>
          </div>

          <div class="modal-actions">
            <button type="button" @click="showExpenseModal = false" class="btn btn-secondary">Cancelar</button>
            <button type="submit" class="btn btn-primary" :disabled="submittingExpense">
              {{ isEditingExpense ? 'Guardar Cambios' : 'Confirmar Gasto' }}
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- MODAL SELECTOR DE PERÍODOS -->
    <div v-if="showMonthsModal" class="modal-backdrop" @click.self="showMonthsModal = false">
      <div class="modal-content months-modal-content">
        <div class="modal-header-row">
          <h3>Seleccionar Período</h3>
          <button type="button" class="btn-close-modal" @click="showMonthsModal = false">✕</button>
        </div>
        <div v-if="loadingMonths" class="loading-months">Cargando períodos...</div>
        <div v-else class="months-modal-list">
          <div
            v-for="m in monthsList"
            :key="m.id"
            :class="['month-option-row', { active: m.month === selectedMonth && m.year === selectedYear }]"
            @click="selectPeriod(m)"
          >
            <div class="month-option-left">
              <span class="month-option-title">Período {{ m.month }} / {{ m.year }}</span>
              <span class="month-option-budget">${{ formatCurrency(m.total_budget) }}</span>
            </div>
            <div class="month-option-right">
              <button
                v-if="authStore.isAdmin"
                type="button"
                @click.stop="toggleMonthStatus(m)"
                :class="['month-status-pill', m.status]"
                title="Cambiar estado"
              >
                {{ m.status === 'open' ? 'Abierto' : 'Cerrado' }}
              </button>
              <span v-else :class="['month-status-pill', m.status]">
                {{ m.status === 'open' ? 'Abierto' : 'Cerrado' }}
              </span>
            </div>
          </div>
          <div v-if="monthsList.length === 0" class="mobile-empty-tickets">
            No hay períodos cargados todavía.
          </div>
        </div>
      </div>
    </div>

    <!-- Modal de Alerta Reutilizable -->
    <ConfirmModal 
      :show="alertModal.show"
      :title="alertModal.title"
      :message="alertModal.message"
      :isAlert="true"
      @confirm="alertModal.show = false"
    />

    <!-- Confirmación de Eliminación de Concepto -->
    <ConfirmModal 
      :show="showConfirmModal"
      title="Eliminar Concepto"
      message="¿Estás seguro de que quieres eliminar este concepto de la lista de selección?"
      type="danger"
      @confirm="handleDeleteConcept(conceptToDeactivate)"
      @cancel="showConfirmModal = false"
    />

    <!-- Confirmación de Eliminación de Gasto -->
    <ConfirmModal 
      :show="showDeleteExpenseModal"
      title="Eliminar Ticket"
      :message="expenseToDelete ? `¿Estás seguro de que quieres eliminar el gasto &quot;${expenseToDelete.description}&quot; por $${formatCurrency(Math.abs(expenseToDelete.amount))}?` : ''"
      type="danger"
      @confirm="handleDeleteExpense"
      @cancel="showDeleteExpenseModal = false"
    />

  </div>
</template>

<style scoped>
.dashboard-view { color: #FFF; }

/* NAVIGATOR */
.header-navigator { display: flex; justify-content: space-between; align-items: center; margin-bottom: 1.5rem; background: #1A1C1D; padding: 0.9rem 1.25rem; border-radius: 12px; border: 1px solid #333; flex-wrap: wrap; gap: 0.75rem; position: relative; }
.month-controls { display: flex; align-items: center; gap: 0.6rem; justify-content: center; }
.period-selector-btn { display: inline-flex; align-items: center; gap: 0.45rem; background: #111; border: 1px solid #333; color: #FFF; padding: 0.45rem 0.9rem; border-radius: 10px; font-size: 1.1rem; font-weight: 800; cursor: pointer; transition: 0.2s; }
.period-selector-btn:hover { border-color: #00FF66; background: #181B1D; }
.period-selector-btn .chevron { font-size: 0.85rem; color: #00FF66; }
.btn-arrow { background: #111; color: #A0A5AA; border: 1px solid #333; width: 34px; height: 34px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 1rem; cursor: pointer; transition: 0.2s; flex-shrink: 0; }
.btn-arrow:hover { color: #FFF; border-color: #555; }
.header-actions-group { display: flex; gap: 0.75rem; align-items: center; flex-wrap: wrap; }

/* MOBILE MENU & FAB (ocultos en desktop) */
.mobile-actions-wrapper { display: none; position: relative; }
.btn-more-mobile { background: #111; color: #FFF; border: 1px solid #333; width: 36px; height: 36px; border-radius: 10px; font-size: 1.2rem; line-height: 1; display: flex; align-items: center; justify-content: center; cursor: pointer; }
.mobile-dropdown-backdrop { position: fixed; inset: 0; z-index: 98; }
.mobile-dropdown { position: absolute; right: 0; top: 44px; background: #1A1C1D; border: 1px solid #333; border-radius: 10px; padding: 0.4rem; min-width: 175px; box-shadow: 0 10px 30px rgba(0,0,0,0.6); z-index: 99; display: flex; flex-direction: column; gap: 0.2rem; }
.dropdown-item { background: transparent; border: none; color: #E0E2E5; padding: 0.65rem 0.8rem; border-radius: 8px; text-align: left; font-size: 0.9rem; display: flex; align-items: center; gap: 0.6rem; cursor: pointer; }
.dropdown-item:hover:not(:disabled) { background: #24272A; }
.dropdown-item:disabled { opacity: 0.4; cursor: not-allowed; }

.fab-register { display: none; position: fixed; right: 20px; bottom: 22px; width: 56px; height: 56px; border-radius: 50%; background: #00FF66; color: #111; border: none; font-size: 2rem; font-weight: 700; line-height: 1; box-shadow: 0 6px 20px rgba(0, 255, 102, 0.35); cursor: pointer; z-index: 90; align-items: center; justify-content: center; transition: transform 0.15s ease; }
.fab-register:active { transform: scale(0.94); }

.open-period-cta { margin-top: 1.5rem; display: flex; justify-content: center; }

/* TICKETS MOBILE (oculto en desktop) */
.mobile-tickets-list { display: none; flex-direction: column; gap: 0.55rem; margin-bottom: 1.75rem; }
.mobile-empty-tickets { text-align: center; padding: 2rem 1rem; color: #7E8286; background: #1A1C1D; border: 1px solid #2A2C2E; border-radius: 10px; font-size: 0.9rem; }
.ticket-row-card { background: #1A1C1D; border: 1px solid #2A2C2E; border-radius: 10px; padding: 0.65rem 0.8rem; display: flex; flex-direction: column; gap: 0.35rem; }
.ticket-line-top { display: flex; justify-content: space-between; align-items: baseline; gap: 0.5rem; }
.ticket-main-info { display: flex; align-items: center; gap: 0.35rem; flex-wrap: wrap; min-width: 0; flex: 1; }
.t-date { font-size: 0.75rem; color: #8A9096; font-variant-numeric: tabular-nums; flex-shrink: 0; }
.t-concept { font-size: 0.65rem !important; margin-right: 0 !important; padding: 0.08rem 0.35rem !important; flex-shrink: 0; }
.t-desc { font-size: 0.9rem; font-weight: 600; color: #FFF; word-break: break-word; }
.t-amount { font-size: 0.95rem; font-weight: 700; color: #00FF66; white-space: nowrap; font-variant-numeric: tabular-nums; flex-shrink: 0; }
.ticket-line-bottom { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; }
.t-meta { font-size: 0.74rem; color: #7E8286; }
.t-meta b { color: #B4B8BC; font-weight: 600; }
.t-actions { display: flex; align-items: center; gap: 0.35rem; flex-shrink: 0; }
.btn-icon-sm { background: #24272A; border: 1px solid #333; border-radius: 6px; padding: 0.2rem 0.4rem; font-size: 0.8rem; cursor: pointer; line-height: 1; }
.btn-icon-sm.btn-del:hover { border-color: #FF4A4A; }

/* DESKTOP TABLE ACTIONS */
.action-buttons { display: flex; gap: 0.4rem; }
.btn-icon { background: #24272A; border: 1px solid #333; border-radius: 6px; padding: 0.3rem 0.5rem; cursor: pointer; transition: 0.2s; }
.btn-icon:hover { border-color: #00FF66; }
.btn-icon.btn-del:hover { border-color: #FF4A4A; }

/* MODAL SELECTOR DE PERÍODOS */
.months-modal-content { max-width: 440px; }
.modal-header-row { display: flex; justify-content: space-between; align-items: center; margin-bottom: 1rem; }
.modal-header-row h3 { margin: 0; }
.btn-close-modal { background: transparent; border: none; color: #8A9096; font-size: 1.2rem; cursor: pointer; }
.loading-months { text-align: center; padding: 2rem; color: #7E8286; }
.months-modal-list { display: flex; flex-direction: column; gap: 0.5rem; max-height: 60vh; overflow-y: auto; }
.month-option-row { display: flex; justify-content: space-between; align-items: center; padding: 0.75rem 0.9rem; background: #111; border: 1px solid #2A2C2E; border-radius: 10px; cursor: pointer; transition: 0.15s; }
.month-option-row:hover { border-color: #555; }
.month-option-row.active { border-color: #00FF66; background: rgba(0, 255, 102, 0.06); }
.month-option-left { display: flex; flex-direction: column; gap: 0.15rem; }
.month-option-title { font-weight: 700; color: #FFF; font-size: 0.95rem; }
.month-option-budget { font-size: 0.8rem; color: #8A9096; }
.month-status-pill { border: none; padding: 0.25rem 0.55rem; border-radius: 6px; font-size: 0.72rem; font-weight: 700; text-transform: uppercase; cursor: pointer; }
.month-status-pill.open { background: rgba(0, 255, 102, 0.15); color: #00FF66; }
.month-status-pill.closed { background: rgba(255, 255, 255, 0.08); color: #999; }

.empty-state { text-align: center; padding: 4rem 2rem; background-color: #1A1C1D; border: 1px dashed #333; border-radius: 12px; color: #7E8286; }

/* SUMMARY CARDS */
.summary-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(260px, 100%), 1fr)); gap: 1.5rem; margin-bottom: 2.5rem; }
.card { padding: 1.5rem; border-radius: 12px; border: 1px solid #333; }
.card.bg-dark { background-color: #1A1C1D; }
.card.bg-success { background-color: rgba(0, 255, 102, 0.05); border-color: rgba(0, 255, 102, 0.2); }
.card.bg-danger { background-color: rgba(255, 74, 74, 0.05); border-color: rgba(255, 74, 74, 0.2); }
.card .label { margin: 0 0 0.5rem 0; font-size: 0.85rem; color: #7E8286; text-transform: uppercase; font-weight: 600; }
.card h3 { margin: 0; font-size: 2rem; color: #FFF; font-weight: 800; letter-spacing: -1px; }

.section-title h3 { color: #FFF; font-size: 1.1rem; border-bottom: 1px solid #333; padding-bottom: 0.5rem; margin-bottom: 1.5rem; }
.section-title.header-with-link { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #333; padding-bottom: 0.5rem; margin-bottom: 1.5rem; }
.section-title.header-with-link h3 { border-bottom: none; margin-bottom: 0; padding-bottom: 0; }
.link-see-all { color: #00FF66; text-decoration: none; font-size: 0.85rem; font-weight: 600; transition: opacity 0.2s; }
.link-see-all:hover { opacity: 0.8; text-decoration: underline; }

/* MEMBERS GRID */
.member-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(260px, 100%), 1fr)); gap: 1.25rem; margin-bottom: 2.5rem; }
.member-card { background: #1A1C1D; padding: 1.25rem; border-radius: 12px; border: 1px solid #333; display: flex; flex-direction: column; gap: 1rem; }
.member-header { display: flex; align-items: center; gap: 1rem; }
.m-avatar { width: 44px; height: 44px; border-radius: 50%; background: #2A2C2E; display: flex; align-items: center; justify-content: center; font-size: 1.2rem; font-weight: 800; color: #FFF; }
.m-info h4 { margin: 0 0 0.25rem 0; color: #FFF; font-size: 1.1rem; }
.m-target { margin: 0; font-size: 0.8rem; color: #7E8286; }
.m-target b { color: #A0A5AA; }

/* PROGRESS BAR */
.progress-bar-container { width: 100%; height: 8px; background: #2A2C2E; border-radius: 4px; overflow: hidden; }
.progress-bar-fill { height: 100%; background: #00FF66; border-radius: 4px; transition: width 0.5s ease-out; }
.progress-bar-fill.over-budget { background: #00E5FF; }

.m-footer { display: flex; justify-content: space-between; }
.m-stat { display: flex; flex-direction: column; }
.m-stat.rt { text-align: right; }
.muted { font-size: 0.75rem; color: #7E8286; text-transform: uppercase; margin-bottom:0.2rem; }
.val { font-size: 1rem; color: #FFF; font-weight: 700; }
.val.warn { color: #FFB020; }
.val.exito { color: #00E5FF; }

/* TABLE RECENT */
.table-container { background-color: #1A1C1D; border-radius: 12px; overflow-x: auto; border: 1px solid #333; margin-bottom: 2rem; }
.data-table { width: 100%; border-collapse: collapse; text-align: left; }
.data-table th, .data-table td { padding: 0.85rem 1.1rem; border-bottom: 1px solid #2A2C2E; }
.cell-description { word-break: break-word; white-space: normal; max-width: 280px; }
.data-table th { color: #7E8286; font-weight: 500; font-size: 0.85rem; }
.data-table tr:hover { background-color: #24272A; }
.font-bold { font-weight: 600; color: #FFF; }
.text-emerald { color: #00FF66; }
.concept-tag { background: rgba(255, 255, 255, 0.1); color: #A0A5AA; padding: 0.1rem 0.4rem; border-radius: 4px; font-size: 0.7rem; text-transform: uppercase; margin-right: 0.5rem; border: 1px solid rgba(255, 255, 255, 0.1); font-weight: normal; }

/* Modal Content Adjustments */
.form-grid { display: flex; flex-direction: column; gap: 1.25rem; }
.form-group label { display: block; margin-bottom: 0.4rem; color: #A0A5AA; font-size: 0.85rem; font-weight: 500; }
.form-group input, .form-group select { width: 100%; padding: 0.8rem 1rem; background: #111; border: 1px solid #333; border-radius: 8px; color: #FFF; font-size: 1rem; }
.form-group input:focus, .form-group select:focus { border-color: #00FF66; outline: none; }
.input-money-wrapper { display: flex; align-items: center; background: #111; border: 1px solid #333; border-radius: 8px; padding-left: 1rem;}
.input-money-wrapper:focus-within { border-color: #00FF66; }
.currency-symbol { color: #00FF66; font-size: 1.4rem; font-weight: 800; }
.big-input input { border: none !important; font-size: 1.4rem; font-weight: 700; padding-left: 0.5rem; outline: none !important;}

.concept-input-group { display: flex; gap: 0.5rem; }
.btn-plus { width: 44px; background: #2A2C2E; border: 1px solid #333; color: #00FF66; border-radius: 8px; font-size: 1.2rem; cursor: pointer; transition: 0.2s; }
.btn-plus:hover { background: #333; border-color: #00FF66; }
.btn-edit { color: #FFB020; margin-left: 0.25rem; font-size: 1rem; }
.btn-danger-soft { color: #FF4A4A; margin-left: 0.25rem; font-size: 1rem; }

.new-concept-mini-form { margin-top: 0.75rem; display: flex; gap: 0.5rem; background: rgba(0, 255, 102, 0.05); padding: 0.75rem; border-radius: 8px; border: 1px dashed rgba(0, 255, 102, 0.3); }
.new-concept-mini-form.editing { background: rgba(255, 176, 32, 0.05); border-color: rgba(255, 176, 32, 0.3); }
.new-concept-mini-form input { flex: 1; padding: 0.5rem !important; font-size: 0.9rem !important; }
.btn-sm { padding: 0.5rem 1rem !important; font-size: 0.85rem !important; }
.mini-actions { display: flex; gap: 0.25rem; }

.modal-actions { display: flex; justify-content: flex-end; gap: 1rem; margin-top: 2.5rem; }

.loading-state { display: flex; flex-direction: column; align-items: center; padding: 5rem; gap: 1rem; color: #7E8286; }
.spinner { width: 40px; height: 40px; border: 4px solid rgba(0,255,102,0.1); border-top: 4px solid #00FF66; border-radius: 50%; animation: spin 1s linear infinite; }
@keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }

@media (max-width: 600px) {
  .dashboard-content { padding-bottom: 4.5rem; }
  .header-navigator { flex-direction: row; flex-wrap: nowrap; justify-content: space-between; align-items: center; padding: 0.6rem 0.75rem; margin-bottom: 1rem; gap: 0.4rem; }
  .month-controls { gap: 0.35rem; flex: 1; justify-content: flex-start; min-width: 0; }
  .period-selector-btn { font-size: 0.95rem; padding: 0.4rem 0.65rem; white-space: nowrap; }
  .btn-arrow { width: 30px; height: 30px; font-size: 0.95rem; }
  .desktop-actions { display: none; }
  .mobile-actions-wrapper { display: block; flex-shrink: 0; }
  .desktop-only-table { display: none; }
  .mobile-tickets-list { display: flex; }
  .fab-register { display: flex; }
  .summary-cards { grid-template-columns: 1fr; gap: 0.85rem; margin-bottom: 1rem; }
  .card { padding: 1.1rem; }
  .card h3 { font-size: 1.5rem; }
  .member-grid { margin-bottom: 1.5rem; }
}
</style>
