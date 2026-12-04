import React, { useState, useMemo } from 'react';
import { Question, DepartmentLine, AuthUser, ParameterConfig, EvaluationCategory } from '../../types';
import { isSystemAdmin } from '../../utils/calculator';
import { initialEvaluationCategories } from '../../data/seedData';
import { 
  Layers, 
  Search, 
  Plus, 
  ChevronDown, 
  ChevronUp, 
  Trash2, 
  CheckCircle2,
  ShieldCheck,
  Building2,
  AlertTriangle,
  Leaf,
  Info,
  Edit3,
  X,
  Tag
} from 'lucide-react';

interface Option1QuestionsViewProps {
  questions: Question[];
  lines: DepartmentLine[];
  onAddQuestion: (question: Question) => void;
  onUpdateQuestion?: (question: Question) => void;
  onDeleteQuestion?: (questionId: string) => void;
  isManager: boolean;
  currentUser: AuthUser | null;
  params?: ParameterConfig;
  onUpdateParams?: (newParams: ParameterConfig) => void;
}

export const Option1QuestionsView: React.FC<Option1QuestionsViewProps> = ({
  questions,
  lines,
  onAddQuestion,
  onUpdateQuestion,
  onDeleteQuestion,
  isManager,
  currentUser,
  params,
  onUpdateParams,
}) => {
  const [activeTab, setActiveTab] = useState<'Category' | 'Chung' | 'Phòng ban' | 'Quản lý' | 'Ranh giới'>('Category');
  const [measurementFilter, setMeasurementFilter] = useState<'all' | 'ghi_nhan' | 'vi_pham'>('all');
  const [selectedLineId, setSelectedLineId] = useState<string>('TM_DV');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({
    TC3: true,
    VH1: true,
    QG: true,
    QH: true,
    TC1: true,
    RG1: true,
  });
  const [expandedCatIds, setExpandedCatIds] = useState<Record<string, boolean>>({});

  // Category Management State
  const categoriesList: EvaluationCategory[] = useMemo(() => {
    return (params?.evaluationCategories && params.evaluationCategories.length > 0)
      ? params.evaluationCategories
      : initialEvaluationCategories;
  }, [params?.evaluationCategories]);

  const [isCatModalOpen, setIsCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<EvaluationCategory | null>(null);
  const [catName, setCatName] = useState('');
  const [catIcon, setCatIcon] = useState('🏷️');
  const [catDesc, setCatDesc] = useState('');
  const [catPillar, setCatPillar] = useState<'general' | 'tech' | 'mgmt'>('general');
  const [catGroupCodesStr, setCatGroupCodesStr] = useState('');
  const [catAllowGhiNhan, setCatAllowGhiNhan] = useState(true);
  const [catAllowViPham, setCatAllowViPham] = useState(true);
  const [catIsBoundary, setCatIsBoundary] = useState(false);

  const openAddCatModal = () => {
    setEditingCat(null);
    setCatName('');
    setCatIcon('🏷️');
    setCatDesc('');
    setCatPillar('general');
    setCatGroupCodesStr('');
    setCatAllowGhiNhan(true);
    setCatAllowViPham(true);
    setCatIsBoundary(false);
    setIsCatModalOpen(true);
  };

  const openEditCatModal = (cat: EvaluationCategory) => {
    setEditingCat(cat);
    setCatName(cat.name);
    setCatIcon(cat.icon || '🏷️');
    setCatDesc(cat.description || '');
    setCatPillar(cat.pillar || 'general');
    setCatGroupCodesStr((cat.groupCodes || []).join(', '));
    setCatAllowGhiNhan(!cat.applicableTypes || cat.applicableTypes.includes('ghi_nhan'));
    setCatAllowViPham(!cat.applicableTypes || cat.applicableTypes.includes('vi_pham'));
    setCatIsBoundary(Boolean(cat.isBoundary));
    setIsCatModalOpen(true);
  };

  const handleSaveCatModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) {
      alert('Vui lòng nhập Tên Category!');
      return;
    }
    if (!onUpdateParams || !params) return;

    const codes = catGroupCodesStr
      .split(',')
      .map(s => s.trim().toUpperCase())
      .filter(Boolean);
    const applicableTypes: ('ghi_nhan' | 'vi_pham')[] = [];
    if (catAllowGhiNhan && !catIsBoundary) applicableTypes.push('ghi_nhan');
    if (catAllowViPham || catIsBoundary) applicableTypes.push('vi_pham');

    const newCat: EvaluationCategory = {
      id: editingCat ? editingCat.id : `CAT_${Date.now().toString().slice(-5)}`,
      name: catName.trim(),
      icon: catIcon.trim() || '🏷️',
      description: catDesc.trim(),
      pillar: catPillar,
      groupCodes: codes,
      applicableTypes: applicableTypes.length > 0 ? applicableTypes : ['ghi_nhan', 'vi_pham'],
      isBoundary: catIsBoundary,
      active: true,
    };

    const nextList = editingCat
      ? categoriesList.map(c => (c.id === editingCat.id ? newCat : c))
      : [...categoriesList, newCat];

    onUpdateParams({
      ...params,
      evaluationCategories: nextList,
    });
    setIsCatModalOpen(false);
  };

  const handleDeleteCat = (catId: string) => {
    if (!onUpdateParams || !params) return;
    if (!window.confirm('Bạn có chắc chắn muốn xóa Category này khỏi danh sách đánh giá nhanh?')) return;
    const nextList = categoriesList.filter(c => c.id !== catId);
    onUpdateParams({
      ...params,
      evaluationCategories: nextList,
    });
  };

  // Modal State for Add / Edit Question
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<Question | null>(null);

  // Form fields state
  const [formId, setFormId] = useState('');
  const [formGroupCode, setFormGroupCode] = useState('');
  const [formGroupName, setFormGroupName] = useState('');
  const [formText, setFormText] = useState('');
  const [formCategory, setFormCategory] = useState<'Chung' | 'Phòng ban' | 'Quản lý' | 'Ranh giới'>('Chung');
  const [formLineId, setFormLineId] = useState<string>('TM_DV');
  const [formScope, setFormScope] = useState('');
  const [formMeasurementType, setFormMeasurementType] = useState('Thang 0-5');

  const openAddModal = () => {
    setEditingQuestion(null);
    setFormId(`TC${Date.now().toString().slice(-4)}`);
    const effectiveTab = activeTab === 'Category' ? 'Chung' : activeTab;
    setFormGroupCode(effectiveTab === 'Chung' ? 'TC1' : effectiveTab === 'Quản lý' ? 'QG' : effectiveTab === 'Ranh giới' ? 'RG1' : 'TC3');
    setFormGroupName(effectiveTab === 'Chung' ? 'Tiêu chí văn hóa chung' : effectiveTab === 'Quản lý' ? 'Năng lực quản lý' : effectiveTab === 'Ranh giới' ? 'Tiêu chí Ranh Giới Đỏ' : 'Tiêu chí chuyên môn');
    setFormText('');
    setFormCategory(effectiveTab);
    setFormLineId(selectedLineId);
    setFormScope('Toàn bộ nhân sự');
    setFormMeasurementType('Thang 0-5');
    setIsModalOpen(true);
  };

  const openEditModal = (q: Question) => {
    setEditingQuestion(q);
    setFormId(q.id);
    setFormGroupCode(q.groupCode);
    setFormGroupName(q.groupName || '');
    setFormText(q.text);
    setFormCategory((q.category || 'Chung') as any);
    setFormLineId(q.lineId || 'TM_DV');
    setFormScope(q.scope || '');
    setFormMeasurementType(q.measurementType || 'Thang 0-5');
    setIsModalOpen(true);
  };

  const handleSaveModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formId.trim() || !formText.trim()) {
      alert('Vui lòng nhập Mã tiêu chí và Nội dung tiêu chí!');
      return;
    }

    const questionData: Question = {
      id: formId.trim(),
      groupCode: formGroupCode.trim() || 'KHAC',
      groupName: formGroupName.trim() || formGroupCode.trim(),
      text: formText.trim(),
      category: formCategory,
      lineId: formCategory === 'Phòng ban' ? formLineId : undefined,
      scope: formScope.trim() || undefined,
      measurementType: formMeasurementType.trim() || 'Thang 0-5',
    };

    if (editingQuestion) {
      if (onUpdateQuestion) {
        onUpdateQuestion(questionData);
      }
    } else {
      onAddQuestion(questionData);
    }

    setIsModalOpen(false);
  };

  // Department line scoping based on user
  const visibleLines = useMemo(() => {
    if (isSystemAdmin(currentUser)) return lines;
    const userLineName = currentUser?.department || '';
    if (!userLineName) return lines;
    const filtered = lines.filter(l => {
      const lName = l.name.toLowerCase();
      const target = userLineName.toLowerCase();
      return lName.includes(target) || target.includes(lName);
    });
    return filtered.length > 0 ? filtered : lines;
  }, [lines, currentUser]);

  // Helper check if question belongs to Management Track
  const isMgmtQuestion = (q: Question) => {
    return (
      q.category === 'Quản lý' || 
      q.groupCode.startsWith('Q') || 
      q.id.startsWith('Q') ||
      (q.scope && (q.scope.includes('Trưởng') || q.scope.includes('Quản lý')))
    );
  };

  // Helper check if question belongs ONLY to Ranh Giới
  const isBoundaryQuestion = (q: Question) => {
    return (
      q.groupCode.startsWith('RG') ||
      q.id.startsWith('RG') ||
      q.category === 'Ranh giới' ||
      (q.groupName && q.groupName.toUpperCase().includes('RANH GIỚI'))
    );
  };

  // Dynamically group questions by groupCode (same logic as running version)
  const groupedData = useMemo(() => {
    const term = searchTerm.toLowerCase().trim();

    const filtered = questions.filter(q => {
      const isMgmt = isMgmtQuestion(q);

      if (!isManager && isMgmt) return false;

      if (activeTab === 'Chung') {
        if (q.category !== 'Chung' || isMgmt || isBoundaryQuestion(q)) return false;
      } else if (activeTab === 'Phòng ban') {
        if (q.category !== 'Phòng ban' || isMgmt || isBoundaryQuestion(q)) return false;
        if (selectedLineId && q.lineId && q.lineId !== selectedLineId) return false;
      } else if (activeTab === 'Quản lý') {
        if (!isMgmt) return false;
      } else if (activeTab === 'Ranh giới') {
        if (!isBoundaryQuestion(q)) return false;
      }

      // Bộ lọc Ghi nhận vs Vi phạm
      if (measurementFilter === 'ghi_nhan' && q.measurementType !== 'ghi nhận') return false;
      if (measurementFilter === 'vi_pham' && q.measurementType !== 'vi phạm') return false;

      if (term) {
        return (
          q.id.toLowerCase().includes(term) ||
          q.text.toLowerCase().includes(term) ||
          q.groupCode.toLowerCase().includes(term) ||
          (q.groupName && q.groupName.toLowerCase().includes(term))
        );
      }
      return true;
    });

    const groupsMap = new Map<string, {
      code: string;
      name: string;
      questions: Question[];
    }>();

    filtered.forEach(q => {
      const code = q.groupCode || 'KHAC';
      if (!groupsMap.has(code)) {
        groupsMap.set(code, {
          code,
          name: q.groupName || code,
          questions: [],
        });
      }
      groupsMap.get(code)!.questions.push(q);
    });

    return Array.from(groupsMap.values());
  }, [questions, activeTab, selectedLineId, searchTerm, isManager]);

  const toggleGroup = (code: string) => {
    setExpandedGroups(prev => ({
      ...prev,
      [code]: prev[code] === undefined ? false : !prev[code]
    }));
  };

  return (
    <div className="space-y-5 pb-16">
      
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-5 rounded-3xl shadow-sm border border-slate-200/80">
        <div>
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 leading-tight">Ma Trận Tiêu Chí Đánh Giá</h2>
              <p className="text-xs text-slate-500 font-medium">Bộ tiêu chí chất lượng thật cho 7 ngạch phòng ban NCTTX</p>
            </div>
          </div>
        </div>

        {isSystemAdmin(currentUser) && (
          <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto flex-wrap">
            {activeTab === 'Category' && onUpdateParams && params ? (
              <button
                type="button"
                onClick={openAddCatModal}
                className="px-4 py-2.5 rounded-2xl bg-[#1B4332] hover:bg-emerald-900 text-white text-xs font-bold shadow-md shadow-emerald-900/20 transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Thêm Category Mới</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={openAddModal}
                className="px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md shadow-emerald-600/20 transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Thêm Tiêu Chí Mới</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Scope Navigation Tabs - ENSURE SINGLE LINE (whitespace-nowrap) */}
      <div className="bg-slate-200/60 p-1.5 rounded-2xl border border-slate-200/80 flex items-center gap-1.5 overflow-x-auto scrollbar-none">
        <button
          type="button"
          onClick={() => setActiveTab('Category')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-all flex items-center gap-1.5 cursor-pointer ${
            activeTab === 'Category'
              ? 'bg-[#1B4332] text-white shadow-md shadow-emerald-900/25'
              : 'text-slate-700 hover:bg-white/60'
          }`}
        >
          <Tag className="w-3.5 h-3.5 shrink-0" />
          <span>🏷️ Danh Mục Category ({categoriesList.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('Chung')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-all flex items-center gap-1.5 ${
            activeTab === 'Chung'
              ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30'
              : 'text-slate-700 hover:bg-white/60'
          }`}
        >
          <Leaf className="w-3.5 h-3.5 shrink-0" />
          <span>🌿 Khung Văn Hóa</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('Phòng ban')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-all flex items-center gap-1.5 ${
            activeTab === 'Phòng ban'
              ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30'
              : 'text-slate-700 hover:bg-white/60'
          }`}
        >
          <Building2 className="w-3.5 h-3.5 shrink-0" />
          <span>🏢 Ngạch Phòng Ban</span>
        </button>

        {isManager && (
          <button
            type="button"
            onClick={() => setActiveTab('Quản lý')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-all flex items-center gap-1.5 ${
              activeTab === 'Quản lý'
                ? 'bg-amber-600 text-white shadow-md shadow-amber-600/30'
                : 'text-amber-800 bg-amber-500/10 border border-amber-500/20 hover:bg-amber-500/20'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>🛡️ Tiêu Chí Quản Lý</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setActiveTab('Ranh giới')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-all flex items-center gap-1.5 ${
            activeTab === 'Ranh giới'
              ? 'bg-rose-600 text-white shadow-md shadow-rose-600/30'
              : 'text-rose-800 bg-rose-500/10 border border-rose-500/20 hover:bg-rose-500/20'
          }`}
        >
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>⚠️ Ranh Giới Đỏ/Vàng</span>
        </button>
      </div>

      {/* CATEGORY MANAGEMENT TAB CONTENT */}
      {activeTab === 'Category' ? (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-emerald-50/80 border border-emerald-200 text-xs text-emerald-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <p className="font-extrabold">🏷️ Cơ chế đánh giá nhanh theo Category</p>
              <p className="text-[11px] text-emerald-800 mt-0.5 leading-relaxed">
                Nhân sự khi lập phiếu chỉ cần bấm chọn đúng <strong>Category</strong> (Vệ sinh, Âm thanh, Tư vấn khách hàng...) và ghi chi tiết vào phần Note — không phải dò tìm từng mục nhỏ.
              </p>
            </div>
            <span className="text-[11px] font-black bg-white px-3 py-1 rounded-xl border border-emerald-200 shrink-0 self-start sm:self-center">
              {categoriesList.length} Category đang hoạt động
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {categoriesList.map((cat) => {
              const codesSet = new Set((cat.groupCodes || []).map(c => c.toUpperCase()));
              const mappedQuestions = questions.filter(q => codesSet.has((q.groupCode || '').toUpperCase()));
              const isExpanded = Boolean(expandedCatIds[cat.id]);
              const pillarLabel = cat.pillar === 'mgmt' ? 'Ngạch Quản lý' : cat.pillar === 'tech' ? 'Ngạch Chuyên môn' : 'Văn hóa chung';

              return (
                <div
                  key={cat.id}
                  className={`bg-white rounded-3xl p-4 shadow-sm border transition-all flex flex-col justify-between gap-3 ${
                    cat.isBoundary ? 'border-rose-200 bg-rose-50/20' : 'border-slate-200/80'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-10 h-10 rounded-2xl bg-slate-100 flex items-center justify-center text-xl shrink-0 border border-slate-200/80">
                          {cat.icon}
                        </span>
                        <div className="min-w-0">
                          <h3 className="text-sm font-black text-slate-900 truncate">{cat.name}</h3>
                          <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                              cat.isBoundary
                                ? 'bg-rose-100 text-rose-800 border-rose-300'
                                : cat.pillar === 'tech'
                                  ? 'bg-blue-50 text-blue-700 border-blue-200'
                                  : cat.pillar === 'mgmt'
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            }`}>
                              {cat.isBoundary ? '🚨 Ranh giới đỏ' : pillarLabel}
                            </span>
                            <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
                              {mappedQuestions.length} tiêu chí tham khảo
                            </span>
                          </div>
                        </div>
                      </div>

                      {isSystemAdmin(currentUser) && onUpdateParams && params && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditCatModal(cat)}
                            className="p-1.5 text-amber-600 hover:text-amber-800 rounded-lg hover:bg-amber-50 transition-all cursor-pointer"
                            title="Sửa Category"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCat(cat.id)}
                            className="p-1.5 text-rose-500 hover:text-rose-700 rounded-lg hover:bg-rose-50 transition-all cursor-pointer"
                            title="Xóa Category"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>

                    <p className="text-xs text-slate-600 leading-relaxed font-medium">
                      {cat.description}
                    </p>

                    {cat.groupCodes && cat.groupCodes.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {cat.groupCodes.map(code => (
                          <span key={code} className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                            {code}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {mappedQuestions.length > 0 && (
                    <div className="pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => setExpandedCatIds(prev => ({ ...prev, [cat.id]: !prev[cat.id] }))}
                        className="w-full flex items-center justify-between text-[11px] font-bold text-emerald-800 hover:text-emerald-950 cursor-pointer"
                      >
                        <span>Xem danh sách {mappedQuestions.length} tiêu chí thuộc nhóm này</span>
                        {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </button>

                      {isExpanded && (
                        <div className="mt-2 space-y-1.5 max-h-52 overflow-y-auto pr-1">
                          {mappedQuestions.map(q => (
                            <div key={q.id} className="p-2 rounded-xl bg-slate-50 border border-slate-200/70 text-[11px] text-slate-700">
                              <span className="font-mono text-[10px] font-black text-emerald-800 bg-emerald-100 px-1.5 py-0.2 rounded mr-1.5">
                                {q.id}
                              </span>
                              <span>{q.text}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
      <>
      {/* Sub-line Department Filter if activeTab === 'Phòng ban' */}
      {activeTab === 'Phòng ban' && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
          {visibleLines.map((line) => (
            <button
              key={line.id}
              onClick={() => setSelectedLineId(line.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-all border ${
                selectedLineId === line.id
                  ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {line.name}
            </button>
          ))}
        </div>
      )}

      {/* Sub-filter: Ghi nhận vs Vi phạm */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-slate-50 p-2.5 rounded-2xl border border-slate-200/80">
        <div className="flex items-center gap-1.5 text-xs flex-wrap">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider pl-1">Phân loại:</span>
          <button
            type="button"
            onClick={() => setMeasurementFilter('all')}
            className={`px-3 py-1.5 rounded-xl font-bold transition-all text-xs cursor-pointer ${
              measurementFilter === 'all'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-200/60 bg-white border border-slate-200'
            }`}
          >
            Tất cả
          </button>
          <button
            type="button"
            onClick={() => setMeasurementFilter('ghi_nhan')}
            className={`px-3 py-1.5 rounded-xl font-bold transition-all text-xs cursor-pointer flex items-center gap-1.5 ${
              measurementFilter === 'ghi_nhan'
                ? 'bg-emerald-700 text-white shadow-sm ring-2 ring-emerald-500/20'
                : 'text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300'
            }`}
          >
            <span>🌟 Tiêu Chí Ghi Nhận</span>
          </button>
          <button
            type="button"
            onClick={() => setMeasurementFilter('vi_pham')}
            className={`px-3 py-1.5 rounded-xl font-bold transition-all text-xs cursor-pointer flex items-center gap-1.5 ${
              measurementFilter === 'vi_pham'
                ? 'bg-amber-700 text-white shadow-sm ring-2 ring-amber-500/20'
                : 'text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-300'
            }`}
          >
            <span>⚠️ Tiêu Chí Vi Phạm / Nhắc Nhở</span>
          </button>
        </div>

        <span className="text-[11px] text-slate-500 font-medium pl-1">
          {groupedData.reduce((acc, g) => acc + g.questions.length, 0)} tiêu chí đang hiển thị
        </span>
      </div>

      {/* Search Input */}
      <div className="relative">
        <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          placeholder="Tìm tiêu chí theo mã (TC3.8, VH1.2, QG1...), tên nhóm hoặc nội dung..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="w-full pl-10 pr-4 py-2.5 bg-white rounded-2xl border border-slate-200 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all shadow-sm"
        />
      </div>

      {/* Questions Accordion Group List */}
      <div className="space-y-4">
        {groupedData.length === 0 ? (
          <div className="text-center py-12 bg-white rounded-3xl border border-slate-200/80">
            <CheckCircle2 className="w-10 h-10 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-semibold text-slate-600">Không tìm thấy tiêu chí nào trong danh mục này</p>
            <p className="text-xs text-slate-400 mt-1">Vui lòng thử tìm kiếm khác hoặc chuyển danh mục tiêu chí</p>
          </div>
        ) : (
          groupedData.map((group) => {
            const isExpanded = expandedGroups[group.code] !== false; // Default expanded
            const isGroupGhiNhan = group.questions.some(q => q.measurementType === 'ghi nhận');
            return (
              <div
                key={group.code}
                className="bg-white rounded-3xl shadow-sm border border-slate-200/80 overflow-hidden transition-all"
              >
                {/* Group Header Bar */}
                <div
                  onClick={() => toggleGroup(group.code)}
                  className="p-4 bg-slate-50/80 hover:bg-slate-100/80 cursor-pointer flex items-center justify-between border-b border-slate-200/60 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0 pr-2 flex-wrap">
                    <span className="font-mono text-xs font-black bg-emerald-600 text-white px-2.5 py-1 rounded-xl shadow-sm shrink-0 whitespace-nowrap">
                      {group.code}
                    </span>
                    <h3 className="font-extrabold text-xs sm:text-sm text-slate-900 truncate">
                      {group.name}
                    </h3>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 whitespace-nowrap border ${
                      isGroupGhiNhan
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                        : 'bg-rose-50 text-rose-800 border-rose-300'
                    }`}>
                      {isGroupGhiNhan ? '🌟 Chấm theo mức độ ghi nhận' : '⚠️ Chấm theo mức độ vi phạm'}
                    </span>
                    <span className="text-[10px] font-bold text-slate-500 bg-slate-200/70 px-2 py-0.5 rounded-full shrink-0 whitespace-nowrap hidden sm:inline-block">
                      {group.questions.length} tiêu chí
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="p-1 rounded-xl bg-white border border-slate-200 text-slate-500">
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </div>
                  </div>
                </div>

                {/* Sub-Criteria Items inside Group */}
                {isExpanded && (
                  <div className="divide-y divide-slate-100 p-2 sm:p-4 space-y-2">
                    {group.questions.map((q) => (
                      <div
                        key={q.id}
                        className="p-3.5 rounded-2xl hover:bg-emerald-50/40 transition-colors flex flex-col sm:flex-row sm:items-start justify-between gap-2.5"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span className="font-mono text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-lg shrink-0 whitespace-nowrap mt-0.5">
                            {q.id}
                          </span>
                          <div className="space-y-1">
                            <p className="text-xs font-extrabold text-slate-800 leading-relaxed">
                              {q.text}
                            </p>
                            {q.scope && (
                              <div className="flex items-center gap-1.5 text-[10px] text-slate-500">
                                <Info className="w-3 h-3 text-slate-400 shrink-0" />
                                <span className="whitespace-nowrap font-medium">Phạm vi: {q.scope}</span>
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-start mt-1 sm:mt-0">
                          <span className={`text-[10px] font-bold px-2.5 py-1 rounded-xl whitespace-nowrap border ${
                            q.measurementType === 'ghi nhận'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                              : 'bg-rose-50 text-rose-800 border-rose-300'
                          }`}>
                            {q.measurementType === 'ghi nhận' ? '🌟 Ghi nhận' : '⚠️ Vi phạm'}
                          </span>
                          {isSystemAdmin(currentUser) && (
                            <>
                              <button
                                onClick={() => openEditModal(q)}
                                className="p-1.5 text-amber-600 hover:text-amber-800 rounded-lg hover:bg-amber-50 transition-all"
                                title="Chỉnh sửa tiêu chí"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              {onDeleteQuestion && (
                                <button
                                  onClick={() => onDeleteQuestion(q.id)}
                                  className="p-1.5 text-rose-500 hover:text-rose-700 rounded-lg hover:bg-rose-50 transition-all"
                                  title="Xóa tiêu chí"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
      </>
      )}

      {/* Admin Add / Edit Category Modal */}
      {isCatModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl shadow-2xl max-w-lg w-full overflow-hidden border border-slate-200 animate-in fade-in zoom-in duration-200 my-auto max-h-[92vh] flex flex-col">
            <div className="p-5 bg-gradient-to-r from-[#1B4332] to-emerald-800 text-white flex items-center justify-between shrink-0">
              <div>
                <h3 className="font-bold text-base">
                  {editingCat ? '✏️ Chỉnh Sửa Category Đánh Giá' : '➕ Thêm Category Đánh Giá Mới'}
                </h3>
                <p className="text-xs text-emerald-100 mt-0.5">
                  Hiển thị trực tiếp trên biểu mẫu đánh giá nhanh cho toàn bộ nhân sự
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCatModalOpen(false)}
                className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-all cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCatModal} className="p-5 space-y-4 text-xs overflow-y-auto overscroll-contain">
              <div className="grid grid-cols-4 gap-3">
                <div className="col-span-1">
                  <label className="block font-bold text-slate-700 mb-1">Biểu tượng:</label>
                  <input
                    type="text"
                    value={catIcon}
                    onChange={(e) => setCatIcon(e.target.value)}
                    placeholder="🧹"
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-center text-base font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div className="col-span-3">
                  <label className="block font-bold text-slate-700 mb-1">Tên Category: <span className="text-rose-500">*</span></label>
                  <input
                    type="text"
                    required
                    value={catName}
                    onChange={(e) => setCatName(e.target.value)}
                    placeholder="VD: Vệ sinh, Âm thanh, Tư vấn khách hàng..."
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Mô tả ngắn (Gợi ý cho nhân sự):</label>
                <textarea
                  rows={2}
                  value={catDesc}
                  onChange={(e) => setCatDesc(e.target.value)}
                  placeholder="Mô tả những tình huống thuộc Category này..."
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Trụ cột điểm tác động:</label>
                  <select
                    value={catPillar}
                    onChange={(e) => setCatPillar(e.target.value as 'general' | 'tech' | 'mgmt')}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="general">🌿 Văn hóa chung</option>
                    <option value="tech">⚙️ Ngạch Chuyên môn</option>
                    <option value="mgmt">🛡️ Ngạch Quản lý</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Mã nhóm tiêu chí con (tùy chọn):</label>
                  <input
                    type="text"
                    value={catGroupCodesStr}
                    onChange={(e) => setCatGroupCodesStr(e.target.value)}
                    placeholder="VD: VH10, VH12, B1, B2"
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="font-bold text-slate-700">Phạm vi áp dụng:</div>
                <div className="flex items-center gap-4 flex-wrap">
                  <label className="flex items-center gap-1.5 cursor-pointer font-bold text-emerald-800">
                    <input
                      type="checkbox"
                      checked={catAllowGhiNhan && !catIsBoundary}
                      disabled={catIsBoundary}
                      onChange={(e) => setCatAllowGhiNhan(e.target.checked)}
                      className="w-4 h-4 rounded accent-emerald-600"
                    />
                    <span>🌟 Ghi nhận (+đ)</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer font-bold text-rose-800">
                    <input
                      type="checkbox"
                      checked={catAllowViPham || catIsBoundary}
                      disabled={catIsBoundary}
                      onChange={(e) => setCatAllowViPham(e.target.checked)}
                      className="w-4 h-4 rounded accent-rose-600"
                    />
                    <span>⚠️ Vi phạm (-đ)</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer font-bold text-rose-900">
                    <input
                      type="checkbox"
                      checked={catIsBoundary}
                      onChange={(e) => setCatIsBoundary(e.target.checked)}
                      className="w-4 h-4 rounded accent-rose-700"
                    />
                    <span>🚨 Ranh giới đỏ</span>
                  </label>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsCatModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#1B4332] hover:bg-emerald-900 text-white font-bold shadow-md cursor-pointer"
                >
                  {editingCat ? 'Lưu Category' : 'Tạo Category Mới'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin Add / Edit Question Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl max-w-lg w-full overflow-hidden border border-slate-200 animate-in fade-in zoom-in duration-200">
            <div className="p-5 bg-gradient-to-r from-emerald-700 to-teal-800 text-white flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base">
                  {editingQuestion ? '✏️ Chỉnh Sửa Tiêu Chí Đánh Giá' : '➕ Thêm Tiêu Chí Đánh Giá Mới'}
                </h3>
                <p className="text-xs text-emerald-100 mt-0.5">
                  Thay đổi chi tiết tham số & tiêu chí đánh giá nhân sự
                </p>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-all"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveModal} className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Mã Tiêu Chí (ID):</label>
                  <input
                    type="text"
                    value={formId}
                    onChange={(e) => setFormId(e.target.value)}
                    disabled={!!editingQuestion}
                    placeholder="VD: TC3.9"
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-60"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Mã Nhóm (Group Code):</label>
                  <input
                    type="text"
                    value={formGroupCode}
                    onChange={(e) => setFormGroupCode(e.target.value)}
                    placeholder="VD: TC3, VH1, QG..."
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Tên Nhóm (Group Name):</label>
                <input
                  type="text"
                  value={formGroupName}
                  onChange={(e) => setFormGroupName(e.target.value)}
                  placeholder="VD: Chất lượng thực hiện công việc (70%)"
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Nội dung Tiêu chí / Câu hỏi:</label>
                <textarea
                  rows={3}
                  value={formText}
                  onChange={(e) => setFormText(e.target.value)}
                  placeholder="Nhập nội dung mô tả chi tiết tiêu chí đánh giá..."
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Phân loại (Category):</label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value as any)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="Chung">🌿 Khung Văn Hóa (Chung)</option>
                    <option value="Phòng ban">🏢 Ngạch Phòng Ban</option>
                    <option value="Quản lý">🛡️ Tiêu Chí Quản Lý</option>
                    <option value="Ranh giới">⚠️ Ranh Giới Đỏ/Vàng</option>
                  </select>
                </div>

                {formCategory === 'Phòng ban' && (
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Ngạch Phòng Ban (Line):</label>
                    <select
                      value={formLineId}
                      onChange={(e) => setFormLineId(e.target.value)}
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    >
                      {lines.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name} ({l.id})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Kiểu Đo Lường:</label>
                  <select
                    value={formMeasurementType}
                    onChange={(e) => setFormMeasurementType(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="Thang 0-5">Thang 0-5</option>
                    <option value="Có/Không">Có / Không (0 hoặc 5)</option>
                    <option value="Điểm thưởng">Điểm thưởng (+)</option>
                    <option value="Điểm trừ">Điểm trừ (-)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Phạm Vi Áp Dụng (Scope):</label>
                <input
                  type="text"
                  value={formScope}
                  onChange={(e) => setFormScope(e.target.value)}
                  placeholder="VD: Toàn bộ nhân sự, Trưởng phòng/Quản lý..."
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-md shadow-emerald-600/20"
                >
                  {editingQuestion ? 'Cập Nhật Tiêu Chí' : 'Tạo Tiêu Chí Mới'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

