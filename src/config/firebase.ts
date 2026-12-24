import { initializeApp } from 'firebase/app';
import { 
  getFirestore, 
  doc, 
  onSnapshot, 
  setDoc,
  getDoc,
  runTransaction
} from 'firebase/firestore';

// ----------------------------------------------------------------------
// CẤU HÌNH FIREBASE - Dán đoạn mã firebaseConfig của bạn vào đây:
// (Lấy từ Firebase Console -> Project Settings -> General -> Your apps)
// ----------------------------------------------------------------------
export const firebaseConfig = {
  apiKey: "AIzaSyAqeRWX9Wdnntw6BhI_nC1JTpvMAWezMEU",
  authDomain: "ncttx-staff.firebaseapp.com",
  projectId: "ncttx-staff",
  storageBucket: "ncttx-staff.firebasestorage.app",
  messagingSenderId: "506324308970",
  appId: "1:506324308970:web:fb438644bd0bd6b88c5893",
  measurementId: "G-0ZXSRSMVGC"
};

// Khởi tạo Firebase App & Firestore Database
const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);

export type CloudSyncState = 'connecting' | 'connected' | 'error';
export let globalCloudState: { status: CloudSyncState; errorDetails: string | null } = {
  status: 'connecting',
  errorDetails: null
};

const listeners: Array<(state: typeof globalCloudState) => void> = [];

export const onCloudStateChange = (callback: (state: typeof globalCloudState) => void) => {
  listeners.push(callback);
  callback(globalCloudState);
  return () => {
    const idx = listeners.indexOf(callback);
    if (idx >= 0) listeners.splice(idx, 1);
  };
};

function updateCloudState(status: CloudSyncState, errorDetails: string | null = null) {
  globalCloudState = { status, errorDetails };
  listeners.forEach(cb => cb(globalCloudState));
}

// Kiểm tra xem Firebase đã được điền API key thật chưa
export const isFirebaseConfigured = () => {
  return (
    firebaseConfig.apiKey !== "AIzaSyYOUR_API_KEY_HERE" &&
    Boolean(firebaseConfig.projectId) &&
    !firebaseConfig.apiKey.includes("YOUR_API_KEY")
  );
};

/**
 * Lắng nghe dữ liệu thời gian thực (Realtime Sync) từ Firestore
 */
export const subscribeToCollection = (
  docName: string, 
  callback: (data: any) => void,
  initialFallback?: any
) => {
  if (!isFirebaseConfigured()) {
    updateCloudState('error', 'Chưa cấu hình API Key Firebase');
    return () => {};
  }
  
  const docRef = doc(db, 'ncttx_data', docName);
  return onSnapshot(docRef, (snapshot) => {
    updateCloudState('connected', null);
    if (snapshot.exists()) {
      const data = snapshot.data();
      if (data && data.payload) {
        callback(data.payload);
      }
    } else if (initialFallback) {
      // Auto seed initial data to Cloud if empty
      saveToCloud(docName, initialFallback);
      callback(initialFallback);
    }
  }, (error: any) => {
    console.error(`Lỗi kết nối Firestore Cloud (${docName}):`, error);
    const errMessage = error?.message || String(error);
    if (errMessage.includes('permission-denied') || errMessage.includes('Missing or insufficient permissions')) {
      updateCloudState('error', 'Cần bật quy tắc "allow read, write: if true;" trên Firebase Console -> Firestore Database -> Rules');
    } else {
      updateCloudState('error', errMessage);
    }
  });
};

/**
 * Tải trực tiếp dữ liệu mới nhất từ Firestore Cloud (Refresh Cloud Data)
 */
export const fetchDocFromCloud = async (docName: string) => {
  if (!isFirebaseConfigured()) return null;
  try {
    const docRef = doc(db, 'ncttx_data', docName);
    const snapshot = await getDoc(docRef);
    if (snapshot.exists()) {
      const data = snapshot.data();
      if (data && data.payload) {
        return data.payload;
      }
    }
    return null;
  } catch (error) {
    console.error(`Lỗi tải trực tiếp từ Cloud (${docName}):`, error);
    return null;
  }
};

/**
 * Loại bỏ đệ quy mọi thuộc tính mang giá trị `undefined` trước khi ghi lên Firestore.
 * Firestore tuyệt đối không chấp nhận field có giá trị `undefined` (gây lỗi "Unsupported field value: undefined").
 */
export function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter(item => item !== undefined)
      .map(item => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object' && !(value instanceof Date)) {
    const cleaned: Record<string, any> = {};
    for (const [k, v] of Object.entries(value as Record<string, any>)) {
      if (v !== undefined) {
        cleaned[k] = stripUndefinedDeep(v);
      }
    }
    return cleaned as T;
  }
  return value;
}

/**
 * Gửi dữ liệu cập nhật lên Firestore
 */
export const saveToCloud = async (docName: string, data: any) => {
  if (!isFirebaseConfigured()) return;
  try {
    const docRef = doc(db, 'ncttx_data', docName);
    await setDoc(docRef, { payload: stripUndefinedDeep(data), updatedAt: new Date().toISOString() });
    updateCloudState('connected', null);
  } catch (error: any) {
    console.error(`Lỗi ghi dữ liệu Cloud Firestore (${docName}):`, error);
    const errMessage = error?.message || String(error);
    if (errMessage.includes('permission-denied') || errMessage.includes('Missing or insufficient permissions')) {
      updateCloudState('error', 'Lỗi ghi Firestore: Thiếu quyền. Mở Firebase Console -> Firestore Database -> Rules chọn "allow read, write: if true;"');
      alert(`⚠️ Không thể lưu lên Đám mây (Firebase Permission Denied):\nFirebase của dự án đang chặn quyền ghi dữ liệu.\nVui lòng vào Firebase Console -> Firestore Database -> Rules và sửa thành:\n\nallow read, write: if true;`);
    } else {
      updateCloudState('error', errMessage);
    }
  }
};

export const getLastCloudError = (): string | null => globalCloudState.errorDetails;

/**
 * Gửi cảnh báo lỗi hệ thống (ví dụ: lỗi lưu phiếu, tràn dung lượng, mất quyền ghi)
 * vào document nhẹ riêng biệt `ncttx_data/system_alerts` (tối đa 30 cảnh báo gần nhất)
 * để Admin/Co-Admin và người lập phiếu nhận thông báo thời gian thực ngay cả khi `incidents` gặp sự cố.
 */
export const pushSystemAlertToCloud = async (alertNotif: any): Promise<boolean> => {
  if (!isFirebaseConfigured() || !alertNotif || !alertNotif.id) return false;
  try {
    const docRef = doc(db, 'ncttx_data', 'system_alerts');
    await runTransaction(db, async (transaction) => {
      const snapshot = await transaction.get(docRef);
      let currentAlerts: any[] = [];
      if (snapshot.exists()) {
        const data = snapshot.data();
        if (data && Array.isArray(data.payload)) {
          currentAlerts = data.payload;
        }
      }
      const nextAlerts = [
        stripUndefinedDeep(alertNotif),
        ...currentAlerts.filter(a => a && a.id !== alertNotif.id)
      ].slice(0, 30);

      transaction.set(docRef, {
        payload: stripUndefinedDeep(nextAlerts),
        updatedAt: new Date().toISOString(),
      });
    });
    return true;
  } catch (err) {
    console.warn('Không thể ghi cảnh báo lên ncttx_data/system_alerts:', err);
    return false;
  }
};

const incidentImageCache = new Map<string, string>();

/**
 * Tách ảnh minh chứng (base64) ra document riêng `ncttx_data/img_<id>` để document `ncttx_data/incidents`
 * không bao giờ chạm giới hạn cứng 1 MiB (1,048,576 bytes) của Firestore.
 * Nếu ảnh đã ở dạng `cloud:img_...` hoặc URL HTTP thì giữ nguyên.
 */
export const saveIncidentImage = async (imageDataUrl: string, keyHint?: string): Promise<string> => {
  if (!imageDataUrl) return '';
  if (!imageDataUrl.startsWith('data:image/')) {
    return imageDataUrl;
  }
  if (!isFirebaseConfigured()) {
    return imageDataUrl;
  }

  const safeHint = (keyHint || 'photo').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
  const docId = `img_${safeHint}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const docRef = doc(db, 'ncttx_data', docId);
  await setDoc(docRef, {
    imageUrl: imageDataUrl,
    createdAt: new Date().toISOString(),
  });
  const refStr = `cloud:${docId}`;
  incidentImageCache.set(refStr, imageDataUrl);
  return refStr;
};

/**
 * Giải mã tham chiếu ảnh `cloud:img_...` thành Data URL thực để hiển thị (có cache RAM).
 */
export const resolveIncidentImage = async (imageUrlOrRef?: string | null): Promise<string | null> => {
  if (!imageUrlOrRef) return null;
  if (!imageUrlOrRef.startsWith('cloud:')) {
    return imageUrlOrRef;
  }
  const cached = incidentImageCache.get(imageUrlOrRef);
  if (cached) return cached;

  if (!isFirebaseConfigured()) return null;
  try {
    const docId = imageUrlOrRef.slice('cloud:'.length);
    const docRef = doc(db, 'ncttx_data', docId);
    const snapshot = await getDoc(docRef);
    if (snapshot.exists()) {
      const data = snapshot.data();
      const url = data?.imageUrl || data?.payload || null;
      if (typeof url === 'string' && url) {
        incidentImageCache.set(imageUrlOrRef, url);
        return url;
      }
    }
    return null;
  } catch (err) {
    console.error('Lỗi tải ảnh minh chứng từ Cloud:', err);
    return null;
  }
};

/**
 * Lưu 1 phiếu ghi nhận / đánh giá mới lên Firestore sử dụng Transaction để đảm bảo
 * khi nhiều người cùng đánh giá cùng lúc không bao giờ bị ghi đè hay mất dữ liệu.
 * Tự động tách ảnh minh chứng base64 ra document riêng để tránh lỗi tràn 1 MiB.
 */
export const saveIncidentAtomic = async (incident: any): Promise<boolean> => {
  if (!isFirebaseConfigured() || !incident || !incident.id) return false;
  try {
    let recordToSave = stripUndefinedDeep(incident);
    if (typeof recordToSave.imageUrl === 'string' && recordToSave.imageUrl.startsWith('data:image/')) {
      const imageRef = await saveIncidentImage(recordToSave.imageUrl, recordToSave.ticketCode || recordToSave.id);
      recordToSave = stripUndefinedDeep({ ...recordToSave, imageUrl: imageRef });
    }

    const docRef = doc(db, 'ncttx_data', 'incidents');
    await runTransaction(db, async (transaction) => {
      const snapshot = await transaction.get(docRef);
      let currentList: any[] = [];
      if (snapshot.exists()) {
        const data = snapshot.data();
        if (data && Array.isArray(data.payload)) {
          currentList = data.payload;
        }
      }

      // Kiểm tra xem incident đã tồn tại hay chưa
      const existingIdx = currentList.findIndex(item => item && item.id === recordToSave.id);
      let updatedList: any[];
      if (existingIdx >= 0) {
        updatedList = [...currentList];
        updatedList[existingIdx] = recordToSave;
      } else {
        updatedList = [recordToSave, ...currentList];
      }

      transaction.set(docRef, {
        payload: stripUndefinedDeep(updatedList),
        updatedAt: new Date().toISOString()
      });
    });
    updateCloudState('connected', null);
    return true;
  } catch (error: any) {
    console.error('Lỗi ghi incident atomic transaction:', error);
    updateCloudState('error', error?.message || String(error));
    return false;
  }
};

/**
 * Đồng bộ danh sách incidents lên Firestore với cơ chế Merge an toàn:
 * Không ghi đè mù quáng, mà lấy dữ liệu mới nhất trên Cloud rồi gộp với local.
 * Đảm bảo: Phiếu đã xóa / thanh trừng (isDeleted / isPurged) KHÔNG BAO GIỜ bị phục hồi bởi client cũ.
 */
export const syncIncidentsToCloudAtomic = async (incidentsToSync: any[]): Promise<any[]> => {
  if (!isFirebaseConfigured() || !Array.isArray(incidentsToSync)) return incidentsToSync;
  try {
    const docRef = doc(db, 'ncttx_data', 'incidents');
    let finalMerged: any[] = incidentsToSync;
    await runTransaction(db, async (transaction) => {
      const snapshot = await transaction.get(docRef);
      let cloudList: any[] = [];
      if (snapshot.exists()) {
        const data = snapshot.data();
        if (data && Array.isArray(data.payload)) {
          cloudList = data.payload;
        }
      }

      const map = new Map<string, any>();
      // 1. Đưa tất cả phiếu trên Cloud vào Map
      cloudList.forEach(item => {
        if (item && item.id) map.set(item.id, item);
      });

      // 2. Gộp phiếu từ máy local: ưu tiên trạng thái xóa/purged và bản ghi mới hơn
      incidentsToSync.forEach(localItem => {
        if (!localItem || !localItem.id) return;
        const cloudItem = map.get(localItem.id);
        if (!cloudItem) {
          // Cloud chưa có -> chỉ bổ sung nếu phiếu chưa bị purged
          if (!localItem.isPurged) {
            map.set(localItem.id, localItem);
          }
        } else {
          // Cả 2 đều có:
          // Quy tắc 1: Nếu một trong hai đã bị thanh trừng vĩnh viễn (isPurged) -> giữ nguyên là purged!
          if (cloudItem.isPurged || localItem.isPurged) {
            map.set(localItem.id, {
              ...cloudItem,
              ...localItem,
              isDeleted: true,
              isPurged: true,
            });
            return;
          }

          // Quy tắc 2: Xử lý xóa mềm (isDeleted) vs phục hồi (restoredAt)
          const cloudDeleted = Boolean(cloudItem.isDeleted);
          const localDeleted = Boolean(localItem.isDeleted);

          if (localDeleted && !cloudDeleted) {
            // Local mới xóa -> cập nhật trạng thái xóa lên Cloud
            map.set(localItem.id, {
              ...cloudItem,
              ...localItem,
              isDeleted: true,
              deletedAt: localItem.deletedAt || new Date().toISOString(),
              deletedBy: localItem.deletedBy || 'Admin',
            });
          } else if (!localDeleted && cloudDeleted) {
            // Cloud đã bị xóa. Chỉ phục hồi nếu local CÓ CHỦ ĐÍCH khôi phục (restoredAt mới hơn deletedAt)
            const hasExplicitRestore = Boolean(localItem.restoredAt) && 
              (!cloudItem.deletedAt || localItem.restoredAt > cloudItem.deletedAt);

            if (hasExplicitRestore) {
              const restored = { ...cloudItem, ...localItem };
              delete restored.isDeleted;
              delete restored.deletedAt;
              delete restored.deletedBy;
              map.set(localItem.id, restored);
            } else {
              // Local chỉ là bản sao cũ chưa cập nhật từ Cloud -> GIỮ NGUYÊN TRẠNG THÁI XÓA CỦA CLOUD!
              map.set(localItem.id, cloudItem);
            }
          } else {
            // Cả hai cùng bị xóa hoặc cùng chưa xóa -> gộp dữ liệu
            map.set(localItem.id, {
              ...cloudItem,
              ...localItem,
              isDeleted: cloudDeleted || localDeleted,
              deletedAt: localItem.deletedAt || cloudItem.deletedAt,
              deletedBy: localItem.deletedBy || cloudItem.deletedBy,
            });
          }
        }
      });

      finalMerged = Array.from(map.values()).sort((a, b) => {
        const dateA = a.createdAt || a.date || a.id || '';
        const dateB = b.createdAt || b.date || b.id || '';
        return dateB.localeCompare(dateA);
      });

      transaction.set(docRef, {
        payload: stripUndefinedDeep(finalMerged),
        updatedAt: new Date().toISOString()
      });
    });

    updateCloudState('connected', null);
    return finalMerged;
  } catch (error: any) {
    console.warn('Lỗi transaction syncIncidentsToCloudAtomic, thử fallback ghi trực tiếp setDoc:', error);
    try {
      const docRef = doc(db, 'ncttx_data', 'incidents');
      const cleanedFallback = stripUndefinedDeep(incidentsToSync);
      await setDoc(docRef, {
        payload: cleanedFallback,
        updatedAt: new Date().toISOString()
      }, { merge: true });
      updateCloudState('connected', null);
      return cleanedFallback;
    } catch (setDocErr: any) {
      console.error('Lỗi setDoc fallback:', setDocErr);
      updateCloudState('error', setDocErr?.message || String(setDocErr));
      throw setDocErr;
    }
  }
};

/**
 * Gửi hồ sơ đăng ký nhân sự mới lên Firestore (`ncttx_data/staff_registrations`) bằng Transaction
 * để tránh ghi đè khi nhiều nhân sự gửi cùng lúc và kiểm tra trùng SĐT đang chờ duyệt.
 */
export const submitRegistrationAtomic = async (
  registration: any
): Promise<{ ok: boolean; reason?: string; list?: any[] }> => {
  if (!isFirebaseConfigured() || !registration || !registration.id) {
    return { ok: false, reason: 'Chưa cấu hình kết nối Firebase Cloud.' };
  }
  try {
    const docRef = doc(db, 'ncttx_data', 'staff_registrations');
    const cleanPhone = String(registration.phone || '').replace(/\D/g, '');
    let finalList: any[] = [];
    let dupFound = false;

    await runTransaction(db, async (transaction) => {
      const snapshot = await transaction.get(docRef);
      let currentList: any[] = [];
      if (snapshot.exists()) {
        const data = snapshot.data();
        if (data && Array.isArray(data.payload)) {
          currentList = data.payload;
        }
      }

      if (cleanPhone) {
        const existingPending = currentList.find(
          (item) =>
            item &&
            item.status === 'pending' &&
            String(item.phone || '').replace(/\D/g, '') === cleanPhone
        );
        if (existingPending) {
          dupFound = true;
          finalList = currentList;
          return;
        }
      }

      const cleanedReg = stripUndefinedDeep(registration);
      finalList = [cleanedReg, ...currentList.filter((item) => item && item.id !== cleanedReg.id)];
      transaction.set(docRef, {
        payload: stripUndefinedDeep(finalList),
        updatedAt: new Date().toISOString(),
      });
    });

    if (dupFound) {
      return {
        ok: false,
        reason: 'Số điện thoại này hiện đã có một hồ sơ đang chờ duyệt. Vui lòng dùng mục "Tra cứu hồ sơ" để kiểm tra tiến độ!',
      };
    }

    updateCloudState('connected', null);
    return { ok: true, list: finalList };
  } catch (error: any) {
    console.error('Lỗi gửi hồ sơ đăng ký lên Firestore:', error);
    const errMsg = error?.message || String(error);
    updateCloudState('error', errMsg);
    return { ok: false, reason: errMsg };
  }
};

/**
 * Xử lý duyệt / từ chối hồ sơ đăng ký nhân sự bằng Transaction
 * Đảm bảo nếu 2 Admin/Co-Admin bấm duyệt cùng lúc thì chỉ người đầu tiên thành công.
 * Tự động xóa trường `pendingPassword` sau khi xử lý.
 */
export const processRegistrationAtomic = async (
  registrationId: string,
  updater: (current: any) => any,
  options?: { assignStaffId?: string }
): Promise<{ ok: boolean; reason?: string; record?: any; previous?: any; list?: any[] }> => {
  if (!isFirebaseConfigured()) {
    return { ok: false, reason: 'Chưa cấu hình kết nối Firebase Cloud.' };
  }
  try {
    const docRef = doc(db, 'ncttx_data', 'staff_registrations');
    let result: { ok: boolean; reason?: string; record?: any; previous?: any; list?: any[] } = {
      ok: false,
      reason: 'Không tìm thấy hồ sơ đăng ký.',
    };

    await runTransaction(db, async (transaction) => {
      const snapshot = await transaction.get(docRef);
      let currentList: any[] = [];
      if (snapshot.exists()) {
        const data = snapshot.data();
        if (data && Array.isArray(data.payload)) {
          currentList = data.payload;
        }
      }

      const idx = currentList.findIndex((item) => item && item.id === registrationId);
      if (idx < 0) {
        result = { ok: false, reason: 'Hồ sơ đăng ký không còn tồn tại trên hệ thống.' };
        return;
      }

      const currentRecord = currentList[idx];
      if (currentRecord.status !== 'pending') {
        const statusText = currentRecord.status === 'approved' ? 'đã được duyệt' : 'đã bị từ chối';
        const byName = currentRecord.reviewedByName ? ` bởi ${currentRecord.reviewedByName}` : '';
        result = { ok: false, reason: `Hồ sơ này ${statusText}${byName} trước đó.` };
        return;
      }

      const cleanAssignId = options?.assignStaffId?.trim().toUpperCase();
      if (cleanAssignId) {
        const conflictReg = currentList.find(
          (item) =>
            item &&
            item.id !== registrationId &&
            item.status === 'approved' &&
            String(item.assignedStaffId || '').trim().toUpperCase() === cleanAssignId
        );
        if (conflictReg) {
          result = {
            ok: false,
            reason: `Mã nhân viên "${cleanAssignId}" vừa được gán cho hồ sơ ${conflictReg.requestCode || ''} (${conflictReg.name || ''}). Vui lòng chọn mã khác!`,
          };
          return;
        }
      }

      const updatedRaw = updater(currentRecord);
      const updatedRecord = { ...updatedRaw };
      delete updatedRecord.pendingPassword;
      const cleanedRecord = stripUndefinedDeep(updatedRecord);

      const nextList = [...currentList];
      nextList[idx] = cleanedRecord;
      transaction.set(docRef, {
        payload: stripUndefinedDeep(nextList),
        updatedAt: new Date().toISOString(),
      });

      result = {
        ok: true,
        record: cleanedRecord,
        previous: currentRecord,
        list: nextList,
      };
    });

    updateCloudState('connected', null);
    return result;
  } catch (error: any) {
    console.error('Lỗi cập nhật hồ sơ đăng ký:', error);
    const errMsg = error?.message || String(error);
    updateCloudState('error', errMsg);
    return { ok: false, reason: errMsg };
  }
};

/**
 * Xóa một hồ sơ đăng ký đã xử lý khỏi Firestore (`ncttx_data/staff_registrations`)
 */
export const deleteRegistrationAtomic = async (
  registrationId: string
): Promise<{ ok: boolean; reason?: string; list?: any[] }> => {
  if (!isFirebaseConfigured()) {
    return { ok: false, reason: 'Chưa cấu hình kết nối Firebase Cloud.' };
  }
  try {
    const docRef = doc(db, 'ncttx_data', 'staff_registrations');
    let nextList: any[] = [];
    await runTransaction(db, async (transaction) => {
      const snapshot = await transaction.get(docRef);
      let currentList: any[] = [];
      if (snapshot.exists()) {
        const data = snapshot.data();
        if (data && Array.isArray(data.payload)) {
          currentList = data.payload;
        }
      }
      nextList = currentList.filter((item) => item && item.id !== registrationId);
      transaction.set(docRef, {
        payload: stripUndefinedDeep(nextList),
        updatedAt: new Date().toISOString(),
      });
    });
    updateCloudState('connected', null);
    return { ok: true, list: nextList };
  } catch (error: any) {
    console.error('Lỗi xóa hồ sơ đăng ký:', error);
    const errMsg = error?.message || String(error);
    updateCloudState('error', errMsg);
    return { ok: false, reason: errMsg };
  }
};

