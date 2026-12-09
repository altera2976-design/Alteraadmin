import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Image,
  ActivityIndicator,
  Modal,
  Alert,
  Platform,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AuthImage from '../../components/AuthImage';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as WebBrowser from 'expo-web-browser';
import * as SecureStore from 'expo-secure-store';
import * as IntentLauncher from 'expo-intent-launcher';
import * as ImagePicker from 'expo-image-picker';
import { THEME } from '../../constants/theme';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { API_URL, STORAGE_KEYS } from '../../constants/config';
import {
  projectApi,
  Project,
  Task,
  ProjectPhoto,
  ProjectIssue,
  ProjectAttachment,
  AuditLogItem,
} from '../../services/projectApi';
import { getSocket } from '../../services/socket';
import api from '../../services/api';

type TabType = 'overview' | 'tasks' | 'team' | 'photos' | 'files' | 'issues' | 'timeline' | 'attendance';

export default function ProjectDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';

  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabType>('overview');

  // Sub-resources
  const [tasks, setTasks] = useState<Task[]>([]);
  const [photos, setPhotos] = useState<ProjectPhoto[]>([]);
  const [issues, setIssues] = useState<ProjectIssue[]>([]);
  const [timeline, setTimeline] = useState<AuditLogItem[]>([]);
  const [siteAttendance, setSiteAttendance] = useState<any[]>([]);
  const [allEmployees, setAllEmployees] = useState<any[]>([]);

  // Modals
  const [taskModalVisible, setTaskModalVisible] = useState(false);
  const [photoModalVisible, setPhotoModalVisible] = useState(false);
  const [fileModalVisible, setFileModalVisible] = useState(false);
  const [issueModalVisible, setIssueModalVisible] = useState(false);
  const [teamModalVisible, setTeamModalVisible] = useState(false);
  const [updateTaskModal, setUpdateTaskModal] = useState<Task | null>(null);

  // Form States
  const [taskName, setTaskName] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskAssignee, setTaskAssignee] = useState('');
  const [taskPriority, setTaskPriority] = useState<'Low' | 'Medium' | 'High' | 'Urgent'>('Medium');
  const [taskDueDate, setTaskDueDate] = useState('');

  const insets = useSafeAreaInsets();
  const [photoUrl, setPhotoUrl] = useState('');
  const [photoAssets, setPhotoAssets] = useState<Array<{ uri: string; name: string; mimeType: string }>>([]);
  const [photoDesc, setPhotoDesc] = useState('');
  const [photoCategory, setPhotoCategory] = useState('Progress');

  const [fileName, setFileName] = useState('');
  const [fileUrl, setFileUrl] = useState('');
  const [fileAsset, setFileAsset] = useState<{ uri: string; name: string; mimeType: string } | null>(null);
  const [fileCategory, setFileCategory] = useState<any>('Design');

  const [issueTitle, setIssueTitle] = useState('');
  const [issueDesc, setIssueDesc] = useState('');
  const [issuePriority, setIssuePriority] = useState<'Low' | 'Medium' | 'High' | 'Urgent'>('High');
  const [issuePhoto, setIssuePhoto] = useState('');
  const [issuePhotoAsset, setIssuePhotoAsset] = useState<{ uri: string; name: string; mimeType: string } | null>(null);
  const [authToken, setAuthToken] = useState<string>('');

  const [selectedEmpId, setSelectedEmpId] = useState('');
  const [selectedRole, setSelectedRole] = useState('Site Engineer');

  const [taskProgress, setTaskProgress] = useState('50');
  const [taskStatus, setTaskStatus] = useState<any>('In Progress');
  const [taskComment, setTaskComment] = useState('');
  const [taskModalImages, setTaskModalImages] = useState<string[]>([]);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadProjectData = useCallback(async () => {
    if (!id) return;
    try {
      const tokenVal = await SecureStore.getItemAsync(STORAGE_KEYS.TOKEN);
      if (tokenVal) setAuthToken(tokenVal);
      const [projRes, tasksRes, photosRes, issuesRes, timelineRes] = await Promise.all([
        projectApi.getProject(id),
        projectApi.getTasks({ projectId: id }),
        projectApi.getProjectPhotos(id),
        projectApi.getIssues({ projectId: id }),
        projectApi.getProjectTimeline(id),
      ]);

      if (projRes?.success) setProject(projRes.data);
      if (tasksRes?.success) setTasks(tasksRes.data || []);
      if (photosRes?.success) setPhotos(photosRes.data || []);
      if (issuesRes?.success) setIssues(issuesRes.data || []);
      if (timelineRes?.success) setTimeline(timelineRes.data || []);

      if (isAdmin) {
        const [attRes, empRes] = await Promise.all([
          projectApi.getProjectAttendance(id),
          api.get('/employees'),
        ]);
        if (attRes?.success) setSiteAttendance(attRes.data || []);
        if (empRes?.data?.success) {
          setAllEmployees(empRes.data.employees || empRes.data.data || []);
        }
      }
    } catch (err: any) {
      console.error('Error fetching project detail:', err);
      Alert.alert('Error', err.response?.data?.message || 'Failed to load project.');
    } finally {
      setLoading(false);
    }
  }, [id, isAdmin]);

  useEffect(() => {
    loadProjectData();

    const socket = getSocket();
    if (socket) {
      const handleUpdate = () => loadProjectData();
      socket.on('project:updated', handleUpdate);
      socket.on('task:created', handleUpdate);
      socket.on('task:updated', handleUpdate);
      socket.on('task:deleted', handleUpdate);
      socket.on('project:photo', handleUpdate);
      socket.on('issue:reported', handleUpdate);
      socket.on('issue:updated', handleUpdate);

      return () => {
        socket.off('project:updated', handleUpdate);
        socket.off('task:created', handleUpdate);
        socket.off('task:updated', handleUpdate);
        socket.off('task:deleted', handleUpdate);
        socket.off('project:photo', handleUpdate);
        socket.off('issue:reported', handleUpdate);
        socket.off('issue:updated', handleUpdate);
      };
    }
  }, [loadProjectData]);

  // Create Task
  const handleCreateTask = async () => {
    if (!taskName.trim() || !taskAssignee) {
      Alert.alert('Validation', 'Please provide task name and select an assigned employee.');
      return;
    }
    try {
      setSubmitting(true);
      await projectApi.createTask({
        projectId: id,
        name: taskName.trim(),
        description: taskDesc.trim(),
        assignedTo: taskAssignee,
        priority: taskPriority,
        dueDate: taskDueDate.trim() || undefined,
      });
      setTaskModalVisible(false);
      setTaskName('');
      setTaskDesc('');
      setTaskAssignee('');
      setTaskDueDate('');
      loadProjectData();
      Alert.alert('Success', 'Task created successfully!');
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.message || 'Failed to create task.');
    } finally {
      setSubmitting(false);
    }
  };

  const [openingFileId, setOpeningFileId] = useState<string | null>(null);

  const getFullAttachmentUrl = (rawUrl?: string) => {
    if (!rawUrl) return '';
    if (rawUrl.startsWith('data:')) return rawUrl;
    const baseHost = API_URL.replace(/\/api\/?$/, '');
    if (rawUrl.startsWith('http://') || rawUrl.startsWith('https://')) {
      if (/http:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?/i.test(rawUrl)) {
        const pathPart = rawUrl.replace(/^http:\/\/[^\/]+/, '');
        return `${baseHost}/${pathPart.replace(/^\/+/, '')}`;
      }
      return rawUrl;
    }
    return `${baseHost}/${rawUrl.replace(/^\/+/, '')}`;
  };

  const handleOpenAttachment = async (att: any) => {
    const rawUrl = att?.fileUrl || att?.url || (att?.driveFileId ? `/api/files/drive/${att.driveFileId}` : att?.driveUrl);
    const finalUrl = getFullAttachmentUrl(rawUrl);
    const rawName = att?.fileName || att?.originalName || att?.name || 'attachment.pdf';
    const mimeType = (att?.mimeType || att?.fileType || '').toLowerCase();
    const attId = att?._id || att?.id || att?.driveFileId || rawName;

    if (!finalUrl) {
      Alert.alert('Invalid File', 'This attachment has no valid file URL.');
      return;
    }

    try {
      setOpeningFileId(attId);
      const token = await SecureStore.getItemAsync(STORAGE_KEYS.TOKEN);
      
      let ext = '.pdf';
      const isPdf = mimeType.includes('pdf') || /\.pdf$/i.test(rawName) || finalUrl.toLowerCase().includes('.pdf');
      if (!isPdf && rawName.includes('.')) ext = `.${rawName.split('.').pop()}`;
      
      const safeBaseName = rawName.replace(/[^a-zA-Z0-9_-]/g, '_');
      const filenameWithExt = safeBaseName.toLowerCase().endsWith(ext.toLowerCase()) ? safeBaseName : `${safeBaseName}${ext}`;
      const localFileUri = `${FileSystem.cacheDirectory}${Date.now()}_${filenameWithExt}`;

      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const downloadRes = await FileSystem.downloadAsync(finalUrl, localFileUri, { headers });

      if (downloadRes.status === 200) {
        if (Platform.OS === 'android') {
          try {
            const contentUri = await FileSystem.getContentUriAsync(downloadRes.uri);
            await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
              data: contentUri,
              flags: 1,
              type: isPdf ? 'application/pdf' : (att?.mimeType || '*/*'),
            });
            return;
          } catch (e: any) {
            console.log('IntentLauncher failed, falling back to Sharing', e);
            if (e.message && e.message.includes('NoActivityFound')) {
               Alert.alert('No PDF Viewer', 'No app found to open PDFs. Please install a PDF viewer from the Play Store.');
               return;
            }
          }
        }

        const canShare = await Sharing.isAvailableAsync();
        if (canShare) {
          try {
            await Sharing.shareAsync(downloadRes.uri, {
              mimeType: isPdf ? 'application/pdf' : (att?.mimeType || 'application/octet-stream'),
              dialogTitle: `Open ${rawName}`,
              UTI: isPdf ? 'com.adobe.pdf' : undefined,
            });
          } catch (shareErr) {
            Alert.alert('Cannot Open File', 'There was an error opening the file. You may need to install an app that supports this file format.');
          }
        } else {
          await WebBrowser.openBrowserAsync(downloadRes.uri);
        }
      } else {
        Alert.alert('Download Failed', 'Could not fetch the document.');
      }
    } catch (err) {
      console.error('File open error:', err);
      Alert.alert('Error', 'Unable to open file.');
    } finally {
      setOpeningFileId(null);
    }
  };

  // Pick Camera & Gallery proof photos
  const handlePickCamera = async () => {
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Permission Required', 'Camera permission is required to capture progress photos.');
        return;
      }
      const result = await ImagePicker.launchCameraAsync({ quality: 0.7, allowsEditing: false });
      if (!result.canceled && result.assets && result.assets.length > 0) {
        setTaskModalImages((prev) => [...prev, result.assets[0].uri]);
      }
    } catch {
      Alert.alert('Camera Error', 'Could not open camera.');
    }
  };

  const handlePickGallery = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Permission Required', 'Gallery permission is required to select progress photos.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        quality: 0.7,
      });
      if (!result.canceled && result.assets && result.assets.length > 0) {
        const uris = result.assets.map((a) => a.uri);
        setTaskModalImages((prev) => [...prev, ...uris]);
      }
    } catch {
      Alert.alert('Gallery Error', 'Could not select images.');
    }
  };

  const handleRemoveTaskImage = (indexToRemove: number) => {
    setTaskModalImages((prev) => prev.filter((_, idx) => idx !== indexToRemove));
  };

  // Update Task Progress
  const handleUpdateTask = async () => {
    if (!updateTaskModal) return;
    try {
      setSubmitting(true);
      const taskId = updateTaskModal._id;

      // Convert local image URIs to base64 attachments for backend storage
      const preparedAttachments: any[] = [];
      for (let i = 0; i < taskModalImages.length; i++) {
        const uri = taskModalImages[i];
        try {
          const filename = uri.split('/').pop() || `proof_${Date.now()}_${i}.jpg`;
          const base64Data = await FileSystem.readAsStringAsync(uri, { encoding: 'base64' });
          const mimeType = filename.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';
          preparedAttachments.push({
            fileName: filename,
            originalName: filename,
            base64Data,
            fileType: mimeType,
            mimeType,
          });
        } catch (fileErr) {
          console.warn('Failed reading image file as base64:', fileErr);
        }
      }

      await projectApi.updateTaskProgress(taskId, {
        progress: Number(taskProgress),
        status: taskStatus,
        comment: taskComment.trim() || undefined,
        attachments: preparedAttachments.length > 0 ? preparedAttachments : undefined,
      });
      setUpdateTaskModal(null);
      setTaskComment('');
      setTaskModalImages([]);
      loadProjectData();
      Alert.alert('Success', 'Task progress and proof images updated!');
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.message || 'Failed to update task.');
    } finally {
      setSubmitting(false);
    }
  };

  const buildImageSource = (rawUrl?: string) => {
    const resolved = getFullAttachmentUrl(rawUrl);
    if (!resolved) return { uri: '' };
    if (resolved.includes('/api/files/drive/') && authToken) {
      return { uri: resolved, headers: { Authorization: `Bearer ${authToken}` } };
    }
    return { uri: resolved };
  };

  const pickSingleImageAsset = async (useCamera: boolean) => {
    try {
      const perm = useCamera
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Permission Required', 'Please grant permission to select an image.');
        return null;
      }
      const res = useCamera
        ? await ImagePicker.launchCameraAsync({ quality: 0.75, allowsEditing: false })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.75 });
      if (!res.canceled && res.assets?.[0]) {
        const asset = res.assets[0];
        const uri = asset.uri;
        const name = asset.fileName || uri.split('/').pop() || `crm_${Date.now()}.jpg`;
        const mimeType = asset.mimeType || (name.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg');
        return { uri, name, mimeType };
      }
    } catch {
      Alert.alert('Error', 'Unable to capture/select image.');
    }
    return null;
  };

  // Upload Progress Photos (single or multiple)
  const handleUploadPhoto = async () => {
    if (photoAssets.length === 0 && !photoUrl.trim()) {
      Alert.alert('Validation', 'Please pick site photo(s) or provide a photo URL.');
      return;
    }
    try {
      setSubmitting(true);
      if (photoAssets.length > 0) {
        const form = new FormData();
        for (const asset of photoAssets) {
          form.append('photos', {
            uri: asset.uri,
            name: asset.name,
            type: asset.mimeType,
          } as any);
        }
        form.append('description', photoDesc.trim());
        form.append('category', photoCategory);
        await projectApi.uploadProgressPhoto(id!, form);
      } else {
        await projectApi.uploadProgressPhoto(id!, {
          photoUrl: photoUrl.trim(),
          description: photoDesc.trim(),
          category: photoCategory,
        });
      }
      setPhotoModalVisible(false);
      setPhotoUrl('');
      setPhotoAssets([]);
      setPhotoDesc('');
      loadProjectData();
      Alert.alert('Success', 'Site photo(s) uploaded to Google Drive (CRM Files)!');
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.message || 'Failed to upload photo.');
    } finally {
      setSubmitting(false);
    }
  };

  // Upload Project File
  const handleUploadFile = async () => {
    if (!fileAsset && (!fileName.trim() || !fileUrl.trim())) {
      Alert.alert('Validation', 'Please pick a file or enter document name and URL.');
      return;
    }
    try {
      setSubmitting(true);
      if (fileAsset) {
        const form = new FormData();
        form.append('file', {
          uri: fileAsset.uri,
          name: fileAsset.name,
          type: fileAsset.mimeType,
        } as any);
        form.append('name', fileName.trim() || fileAsset.name);
        form.append('category', fileCategory);
        await projectApi.uploadProjectFile(id!, form);
      } else {
        await projectApi.uploadProjectFile(id!, {
          name: fileName.trim(),
          url: fileUrl.trim(),
          category: fileCategory,
        });
      }
      setFileModalVisible(false);
      setFileName('');
      setFileUrl('');
      setFileAsset(null);
      loadProjectData();
      Alert.alert('Success', 'Document uploaded to Google Drive (CRM Files)!');
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.message || 'Failed to upload document.');
    } finally {
      setSubmitting(false);
    }
  };

  // Report Issue
  const handleReportIssue = async () => {
    if (!issueTitle.trim() || !issueDesc.trim()) {
      Alert.alert('Validation', 'Please enter issue title and description.');
      return;
    }
    try {
      setSubmitting(true);
      if (issuePhotoAsset) {
        const form = new FormData();
        form.append('projectId', id!);
        form.append('title', issueTitle.trim());
        form.append('description', issueDesc.trim());
        form.append('priority', issuePriority);
        form.append('photo', {
          uri: issuePhotoAsset.uri,
          name: issuePhotoAsset.name,
          type: issuePhotoAsset.mimeType,
        } as any);
        await projectApi.reportIssue(form);
      } else {
        await projectApi.reportIssue({
          projectId: id!,
          title: issueTitle.trim(),
          description: issueDesc.trim(),
          priority: issuePriority,
          photo: issuePhoto.trim() || undefined,
        });
      }
      setIssueModalVisible(false);
      setIssueTitle('');
      setIssueDesc('');
      setIssuePhoto('');
      setIssuePhotoAsset(null);
      loadProjectData();
      Alert.alert('Success', 'Issue reported to Admins.');
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.message || 'Failed to report issue.');
    } finally {
      setSubmitting(false);
    }
  };

  // Assign Team Member
  const handleAssignTeam = async () => {
    if (!selectedEmpId) {
      Alert.alert('Validation', 'Please select an employee to assign.');
      return;
    }
    try {
      setSubmitting(true);
      await projectApi.assignTeamMember(id!, {
        userId: selectedEmpId,
        role: selectedRole,
      });
      setTeamModalVisible(false);
      setSelectedEmpId('');
      loadProjectData();
      Alert.alert('Success', 'Team member assigned successfully!');
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.message || 'Failed to assign team member.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.centerRoot}>
        <ActivityIndicator size="large" color={THEME.colors.primary} />
        <Text style={styles.loadingText}>Loading Project Details...</Text>
      </View>
    );
  }

  if (!project) {
    return (
      <View style={styles.centerRoot}>
        <Ionicons name="alert-circle-outline" size={48} color="#999" />
        <Text style={styles.notFoundTitle}>Project Not Found</Text>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Text style={styles.backBtnText}>Go Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      {/* Top Header Bar */}
      <View style={[styles.topBar, { paddingTop: Math.max(insets.top + 8, 12) }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backIconBtn}>
          <Ionicons name="arrow-back" size={24} color="#111" />
        </TouchableOpacity>
        <View style={{ flex: 1, marginHorizontal: 12 }}>
          <Text style={styles.topBarSub}>{project.projectId}</Text>
          <Text style={styles.topBarTitle} numberOfLines={1}>
            {project.name}
          </Text>
        </View>
        <View
          style={[
            styles.statusTag,
            project.status === 'Completed'
              ? styles.statusTagCompleted
              : project.status === 'In Progress'
              ? styles.statusTagProgress
              : styles.statusTagDefault,
          ]}
        >
          <Text style={styles.statusTagText}>{project.status}</Text>
        </View>
      </View>

      {/* Navigation Tabs */}
      <View style={styles.tabsContainer}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabsScroll}>
          <TouchableOpacity
            style={[styles.tabBtn, activeTab === 'overview' && styles.tabBtnActive]}
            onPress={() => setActiveTab('overview')}
          >
            <Ionicons name="information-circle-outline" size={16} color={activeTab === 'overview' ? THEME.colors.primary : '#666'} />
            <Text style={[styles.tabBtnText, activeTab === 'overview' && styles.tabBtnTextActive]}>Overview</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabBtn, activeTab === 'tasks' && styles.tabBtnActive]}
            onPress={() => setActiveTab('tasks')}
          >
            <Ionicons name="checkbox-outline" size={16} color={activeTab === 'tasks' ? THEME.colors.primary : '#666'} />
            <Text style={[styles.tabBtnText, activeTab === 'tasks' && styles.tabBtnTextActive]}>Tasks ({tasks.length})</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabBtn, activeTab === 'team' && styles.tabBtnActive]}
            onPress={() => setActiveTab('team')}
          >
            <Ionicons name="people-outline" size={16} color={activeTab === 'team' ? THEME.colors.primary : '#666'} />
            <Text style={[styles.tabBtnText, activeTab === 'team' && styles.tabBtnTextActive]}>Team ({project.assignedTeam?.length || 0})</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabBtn, activeTab === 'photos' && styles.tabBtnActive]}
            onPress={() => setActiveTab('photos')}
          >
            <Ionicons name="camera-outline" size={16} color={activeTab === 'photos' ? THEME.colors.primary : '#666'} />
            <Text style={[styles.tabBtnText, activeTab === 'photos' && styles.tabBtnTextActive]}>Photos ({photos.length})</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabBtn, activeTab === 'files' && styles.tabBtnActive]}
            onPress={() => setActiveTab('files')}
          >
            <Ionicons name="document-attach-outline" size={16} color={activeTab === 'files' ? THEME.colors.primary : '#666'} />
            <Text style={[styles.tabBtnText, activeTab === 'files' && styles.tabBtnTextActive]}>Files ({project.attachments?.length || 0})</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabBtn, activeTab === 'issues' && styles.tabBtnActive]}
            onPress={() => setActiveTab('issues')}
          >
            <Ionicons name="warning-outline" size={16} color={activeTab === 'issues' ? THEME.colors.primary : '#666'} />
            <Text style={[styles.tabBtnText, activeTab === 'issues' && styles.tabBtnTextActive]}>Issues ({issues.length})</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabBtn, activeTab === 'timeline' && styles.tabBtnActive]}
            onPress={() => setActiveTab('timeline')}
          >
            <Ionicons name="time-outline" size={16} color={activeTab === 'timeline' ? THEME.colors.primary : '#666'} />
            <Text style={[styles.tabBtnText, activeTab === 'timeline' && styles.tabBtnTextActive]}>Timeline</Text>
          </TouchableOpacity>

          {isAdmin && (
            <TouchableOpacity
              style={[styles.tabBtn, activeTab === 'attendance' && styles.tabBtnActive]}
              onPress={() => setActiveTab('attendance')}
            >
              <Ionicons name="location-outline" size={16} color={activeTab === 'attendance' ? THEME.colors.primary : '#666'} />
              <Text style={[styles.tabBtnText, activeTab === 'attendance' && styles.tabBtnTextActive]}>Site Attendance</Text>
            </TouchableOpacity>
          )}
        </ScrollView>
      </View>

      {/* Main Tab Content */}
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* ========================================================================= */}
        {/* 1. OVERVIEW TAB */}
        {/* ========================================================================= */}
        {activeTab === 'overview' && (
          <View style={styles.tabContent}>
            {/* Progress Card */}
            <View style={styles.infoCard}>
              <View style={styles.infoHeaderRow}>
                <Text style={styles.cardHeaderTitle}>Progress & Health</Text>
                <Text style={styles.progressPercent}>{project.progress || 0}%</Text>
              </View>
              <View style={styles.progressBg}>
                <View style={[styles.progressFill, { width: `${project.progress || 0}%` }]} />
              </View>
              <View style={styles.datesRow}>
                <Text style={styles.dateLabel}>Start: <Text style={styles.dateVal}>{project.startDate || '—'}</Text></Text>
                <Text style={styles.dateLabel}>Deadline: <Text style={styles.dateVal}>{project.expectedCompletionDate || project.deadline || '—'}</Text></Text>
              </View>
            </View>

            {/* Project Cover Image + Update Option */}
            <View style={{ marginBottom: 14, borderRadius: 12, overflow: 'hidden', backgroundColor: '#F1F5F9', position: 'relative' }}>
              <AuthImage
                src={project.image}
                style={{ width: '100%', height: 180 }}
                resizeMode="cover"
                placeholderHeight={105}
                placeholderText="No Cover Image"
              />
              {isAdmin && (
                <TouchableOpacity
                  style={{ position: 'absolute', right: 10, bottom: 10, backgroundColor: 'rgba(15,23,42,0.78)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, flexDirection: 'row', alignItems: 'center', gap: 6 }}
                  onPress={async () => {
                    const picked = await pickSingleImageAsset(false);
                    if (!picked) return;
                    try {
                      setSubmitting(true);
                      const form = new FormData();
                      form.append('image', { uri: picked.uri, name: picked.name, type: picked.mimeType } as any);
                      await projectApi.updateProject(id!, form);
                      loadProjectData();
                      Alert.alert('Success', 'Project cover image updated!');
                    } catch (err: any) {
                      Alert.alert('Error', err?.response?.data?.message || 'Failed to update cover image.');
                    } finally {
                      setSubmitting(false);
                    }
                  }}
                >
                  <Ionicons name="camera" size={14} color="#fff" />
                  <Text style={{ color: '#fff', fontSize: 12, fontWeight: '600' }}>Update Cover</Text>
                </TouchableOpacity>
              )}
            </View>

            {/* Financial Summary (ADMIN ONLY — Hidden from Employees) */}
            {isAdmin && project.budget ? (
              <View style={styles.financialCard}>
                <View style={styles.infoHeaderRow}>
                  <Text style={styles.financialTitle}>Financial Summary</Text>
                  <View style={styles.adminBadge}>
                    <Text style={styles.adminBadgeText}>Admin Confidential</Text>
                  </View>
                </View>

                <View style={styles.finGrid}>
                  <View style={styles.finItem}>
                    <Text style={styles.finLabel}>Project Value</Text>
                    <Text style={styles.finVal}>₹{Number(project.value || 0).toLocaleString('en-IN')}</Text>
                  </View>
                  <View style={styles.finItem}>
                    <Text style={styles.finLabel}>Approved Budget</Text>
                    <Text style={styles.finVal}>₹{Number(project.budget.approvedBudget || 0).toLocaleString('en-IN')}</Text>
                  </View>
                  <View style={styles.finItem}>
                    <Text style={styles.finLabel}>Payments Received</Text>
                    <Text style={[styles.finVal, { color: '#2ECC71' }]}>
                      ₹{Number(project.paymentSummary?.paymentsReceived || 0).toLocaleString('en-IN')}
                    </Text>
                  </View>
                  <View style={styles.finItem}>
                    <Text style={styles.finLabel}>Pending Balance</Text>
                    <Text style={[styles.finVal, { color: '#E74C3C' }]}>
                      ₹{Number(project.paymentSummary?.pendingPayments || 0).toLocaleString('en-IN')}
                    </Text>
                  </View>
                </View>
              </View>
            ) : null}

            {/* Client & Site Details */}
            <View style={styles.infoCard}>
              <Text style={styles.cardHeaderTitle}>Client & Location</Text>
              <View style={styles.detailRow}>
                <Ionicons name="person" size={16} color="#666" />
                <Text style={styles.detailLabel}>Client:</Text>
                <Text style={styles.detailVal}>{project.client}</Text>
              </View>
              {project.clientContact?.phone ? (
                <View style={styles.detailRow}>
                  <Ionicons name="call" size={16} color="#666" />
                  <Text style={styles.detailLabel}>Phone:</Text>
                  <Text style={styles.detailVal}>{project.clientContact.phone}</Text>
                </View>
              ) : null}
              {project.clientContact?.email ? (
                <View style={styles.detailRow}>
                  <Ionicons name="mail" size={16} color="#666" />
                  <Text style={styles.detailLabel}>Email:</Text>
                  <Text style={styles.detailVal}>{project.clientContact.email}</Text>
                </View>
              ) : null}
              <View style={styles.detailRow}>
                <Ionicons name="location" size={16} color="#666" />
                <Text style={styles.detailLabel}>Site Address:</Text>
                <Text style={styles.detailVal}>{project.projectAddress || 'Not specified'}</Text>
              </View>
              <View style={styles.detailRow}>
                <Ionicons name="business" size={16} color="#666" />
                <Text style={styles.detailLabel}>Project Type:</Text>
                <Text style={styles.detailVal}>{project.projectType}</Text>
              </View>
              <View style={styles.detailRow}>
                <Ionicons name="flag" size={16} color="#666" />
                <Text style={styles.detailLabel}>Priority:</Text>
                <Text style={[styles.detailVal, { fontWeight: '700', color: THEME.colors.primary }]}>
                  {project.priority}
                </Text>
              </View>
            </View>

            {/* Description */}
            {project.description ? (
              <View style={styles.infoCard}>
                <Text style={styles.cardHeaderTitle}>Scope & Notes</Text>
                <Text style={styles.descText}>{project.description}</Text>
              </View>
            ) : null}
          </View>
        )}

        {/* ========================================================================= */}
        {/* 2. TASKS TAB */}
        {/* ========================================================================= */}
        {activeTab === 'tasks' && (
          <View style={styles.tabContent}>
            <View style={styles.sectionTopRow}>
              <Text style={styles.sectionHeaderTitle}>Project Tasks ({tasks.length})</Text>
              {isAdmin && (
                <TouchableOpacity
                  style={styles.addSmallBtn}
                  onPress={() => setTaskModalVisible(true)}
                  activeOpacity={0.8}
                >
                  <Ionicons name="add" size={16} color="#fff" />
                  <Text style={styles.addSmallBtnText}>Add Task</Text>
                </TouchableOpacity>
              )}
            </View>

            {tasks.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="checkbox-outline" size={40} color="#bbb" />
                <Text style={styles.emptyCardTitle}>No Tasks Created</Text>
                <Text style={styles.emptyCardSub}>Break down the project work items into trackable tasks.</Text>
              </View>
            ) : (
              tasks.map((t) => {
                const canUpdate = isAdmin || t.assignedTo === user?._id;
                return (
                  <View key={t._id} style={styles.taskCard}>
                    <View style={styles.taskCardTop}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.taskIdLabel}>{t.taskId}</Text>
                        <Text style={styles.taskTitle}>{t.name}</Text>
                      </View>
                      <View
                        style={[
                          styles.taskPriorityTag,
                          t.priority === 'Urgent' || t.priority === 'High'
                            ? styles.priorityHigh
                            : styles.priorityMedium,
                        ]}
                      >
                        <Text style={styles.priorityText}>{t.priority}</Text>
                      </View>
                    </View>

                    {t.description ? <Text style={styles.taskDesc}>{t.description}</Text> : null}

                    <View style={styles.taskAssigneeRow}>
                      <Ionicons name="person-circle-outline" size={16} color="#666" />
                      <Text style={styles.assigneeText}>
                        Assigned to: <Text style={{ fontWeight: '700', color: '#111' }}>{t.assignedToName || 'Unassigned'}</Text>
                      </Text>
                    </View>

                    {t.dueDate ? (
                      <View style={styles.taskAssigneeRow}>
                        <Ionicons name="calendar-outline" size={14} color="#666" />
                        <Text style={styles.dueDateText}>Due: {t.dueDate}</Text>
                      </View>
                    ) : null}

                    {t.attachments && t.attachments.length > 0 ? (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 }}>
                        <Ionicons name="attach-outline" size={13} color="#7A131A" />
                        <Text style={{ fontSize: 11, color: '#7A131A', fontWeight: '700' }}>
                          Attachments: {t.attachments.length} {t.attachments.length === 1 ? 'file' : 'files'}
                        </Text>
                      </View>
                    ) : null}

                    <View style={styles.taskFooter}>
                      <View style={styles.taskProgressRow}>
                        <View style={styles.taskProgressBg}>
                          <View style={[styles.taskProgressFill, { width: `${t.progress || 0}%` }]} />
                        </View>
                        <Text style={styles.taskProgressText}>
                          {t.progress || 0}% ({t.status === 'Blocked' ? 'On Hold' : t.status === 'To Do' ? 'Pending' : t.status})
                        </Text>
                      </View>

                      {canUpdate && (
                        <TouchableOpacity
                          style={styles.taskUpdateBtn}
                          onPress={() => {
                            setUpdateTaskModal(t);
                            setTaskProgress(String(t.progress || 0));
                            const initialStatus =
                              t.status === 'Blocked' || t.status === 'On Hold'
                                ? 'On Hold'
                                : t.status === 'To Do' || t.status === 'Pending'
                                ? 'Pending'
                                : t.status || 'In Progress';
                            setTaskStatus(initialStatus);
                            setTaskComment('');
                            setTaskModalImages([]);
                          }}
                        >
                          <Text style={styles.taskUpdateBtnText}>Update</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                );
              })
            )}
          </View>
        )}

        {/* ========================================================================= */}
        {/* 3. TEAM TAB */}
        {/* ========================================================================= */}
        {activeTab === 'team' && (
          <View style={styles.tabContent}>
            <View style={styles.sectionTopRow}>
              <Text style={styles.sectionHeaderTitle}>Project Team</Text>
              {isAdmin && (
                <TouchableOpacity
                  style={styles.addSmallBtn}
                  onPress={() => setTeamModalVisible(true)}
                  activeOpacity={0.8}
                >
                  <Ionicons name="person-add" size={14} color="#fff" />
                  <Text style={styles.addSmallBtnText}>Assign Member</Text>
                </TouchableOpacity>
              )}
            </View>

            {/* Project Manager Card */}
            {project.projectManager?.name ? (
              <View style={styles.pmCard}>
                <View style={styles.pmBadge}>
                  <Text style={styles.pmBadgeText}>PROJECT MANAGER</Text>
                </View>
                <Text style={styles.pmName}>{project.projectManager.name}</Text>
                {project.projectManager.email ? <Text style={styles.pmContact}>{project.projectManager.email}</Text> : null}
                {project.projectManager.phone ? <Text style={styles.pmContact}>{project.projectManager.phone}</Text> : null}
              </View>
            ) : null}

            {/* Assigned Team Members */}
            {project.assignedTeam && project.assignedTeam.length > 0 ? (
              project.assignedTeam.map((member) => (
                <View key={member.userId} style={styles.teamMemberCard}>
                  <View style={styles.memberAvatar}>
                    <Text style={styles.memberAvatarText}>{member.name.charAt(0)}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.memberName}>{member.name}</Text>
                    <View style={styles.memberRoleTag}>
                      <Text style={styles.memberRoleText}>{member.role}</Text>
                    </View>
                    {member.phone ? <Text style={styles.memberPhone}>{member.phone}</Text> : null}
                  </View>

                  {isAdmin && (
                    <TouchableOpacity
                      onPress={async () => {
                        Alert.alert('Confirm Removal', `Remove ${member.name} from this project?`, [
                          { text: 'Cancel', style: 'cancel' },
                          {
                            text: 'Remove',
                            style: 'destructive',
                            onPress: async () => {
                              try {
                                await projectApi.removeTeamMember(id!, member.userId);
                                loadProjectData();
                              } catch (err: any) {
                                Alert.alert('Error', err.response?.data?.message || 'Failed to remove.');
                              }
                            },
                          },
                        ]);
                      }}
                    >
                      <Ionicons name="trash-outline" size={20} color="#E74C3C" />
                    </TouchableOpacity>
                  )}
                </View>
              ))
            ) : (
              <View style={styles.emptyCard}>
                <Ionicons name="people-outline" size={40} color="#bbb" />
                <Text style={styles.emptyCardTitle}>No Team Assigned</Text>
                <Text style={styles.emptyCardSub}>Assign designers, site engineers, and supervisors to this project.</Text>
              </View>
            )}
          </View>
        )}

        {/* ========================================================================= */}
        {/* 4. PHOTOS TAB */}
        {/* ========================================================================= */}
        {activeTab === 'photos' && (
          <View style={styles.tabContent}>
            <View style={styles.sectionTopRow}>
              <Text style={styles.sectionHeaderTitle}>Site Progress Photos ({photos.length})</Text>
              <TouchableOpacity
                style={styles.addSmallBtn}
                onPress={() => setPhotoModalVisible(true)}
                activeOpacity={0.8}
              >
                <Ionicons name="camera" size={14} color="#fff" />
                <Text style={styles.addSmallBtnText}>Upload Photo</Text>
              </TouchableOpacity>
            </View>

            {photos.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="camera-outline" size={40} color="#bbb" />
                <Text style={styles.emptyCardTitle}>No Photos Uploaded</Text>
                <Text style={styles.emptyCardSub}>Upload daily site progress photos to keep admins and team aligned.</Text>
              </View>
            ) : (
              <View style={styles.photosGrid}>
                {photos.map((p) => (
                  <View key={p._id} style={styles.photoItemCard}>
                    <TouchableOpacity
                      onPress={() => setPreviewImageUrl(getFullAttachmentUrl(p.photoUrl))}
                      activeOpacity={0.85}
                    >
                      <AuthImage
                        src={p.photoUrl}
                        style={styles.photoImg}
                        resizeMode="cover"
                        placeholderHeight={115}
                        placeholderText="Photo Unavailable"
                      />
                    </TouchableOpacity>
                    {isAdmin && (
                      <TouchableOpacity
                        style={{
                          position: 'absolute',
                          top: 6,
                          right: 6,
                          backgroundColor: 'rgba(220,38,38,0.9)',
                          borderRadius: 14,
                          padding: 5,
                        }}
                        onPress={() => {
                          Alert.alert('Delete Photo', 'Remove this project photo?', [
                            { text: 'Cancel', style: 'cancel' },
                            {
                              text: 'Delete',
                              style: 'destructive',
                              onPress: async () => {
                                try {
                                  await projectApi.deleteProjectPhoto(id!, p._id);
                                  setPhotos((prev) => prev.filter((item) => item._id !== p._id));
                                  loadProjectData();
                                } catch (err: any) {
                                  Alert.alert('Error', err?.response?.data?.message || 'Failed to delete photo.');
                                }
                              },
                            },
                          ]);
                        }}
                      >
                        <Ionicons name="trash-outline" size={14} color="#fff" />
                      </TouchableOpacity>
                    )}
                    <View style={styles.photoMeta}>
                      <Text style={styles.photoDesc} numberOfLines={2}>
                        {p.description || 'Site Progress Photo'}
                      </Text>
                      <Text style={styles.photoUploader}>
                        By {p.uploadedByName} • {new Date(p.capturedAt).toLocaleDateString('en-IN')}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>
            )}
          </View>
        )}

        {/* ========================================================================= */}
        {/* 5. FILES TAB */}
        {/* ========================================================================= */}
        {activeTab === 'files' && (
          <View style={styles.tabContent}>
            <View style={styles.sectionTopRow}>
              <Text style={styles.sectionHeaderTitle}>Project Documents</Text>
              <TouchableOpacity
                style={styles.addSmallBtn}
                onPress={() => setFileModalVisible(true)}
                activeOpacity={0.8}
              >
                <Ionicons name="cloud-upload" size={14} color="#fff" />
                <Text style={styles.addSmallBtnText}>Upload Document</Text>
              </TouchableOpacity>
            </View>

            {project.attachments && project.attachments.length > 0 ? (
              project.attachments.map((file) => (
                <TouchableOpacity
                  key={file._id || file.url}
                  style={styles.fileCard}
                  onPress={() => handleOpenAttachment(file)}
                  activeOpacity={0.8}
                >
                  <View style={styles.fileIconWrap}>
                    <Ionicons name="document-text" size={24} color={THEME.colors.primary} />
                  </View>
                  <View style={{ flex: 1, marginHorizontal: 10 }}>
                    <Text style={styles.fileName} numberOfLines={1}>
                      {file.name}
                    </Text>
                    <View style={styles.fileCatTag}>
                      <Text style={styles.fileCatText}>{file.category}</Text>
                    </View>
                  </View>
                  {isAdmin && file._id ? (
                    <TouchableOpacity
                      onPress={async () => {
                        try {
                          await projectApi.deleteProjectFile(id!, file._id!);
                          loadProjectData();
                        } catch (err: any) {
                          Alert.alert('Error', 'Failed to delete file.');
                        }
                      }}
                    >
                      <Ionicons name="trash-outline" size={20} color="#E74C3C" />
                    </TouchableOpacity>
                  ) : null}
                </TouchableOpacity>
              ))
            ) : (
              <View style={styles.emptyCard}>
                <Ionicons name="document-attach-outline" size={40} color="#bbb" />
                <Text style={styles.emptyCardTitle}>No Documents Attached</Text>
                <Text style={styles.emptyCardSub}>Upload architectural blueprints, quotations, material specs and invoices.</Text>
              </View>
            )}
          </View>
        )}

        {/* ========================================================================= */}
        {/* 6. ISSUES TAB */}
        {/* ========================================================================= */}
        {activeTab === 'issues' && (
          <View style={styles.tabContent}>
            <View style={styles.sectionTopRow}>
              <Text style={styles.sectionHeaderTitle}>Site Issues ({issues.length})</Text>
              <TouchableOpacity
                style={[styles.addSmallBtn, { backgroundColor: '#E74C3C' }]}
                onPress={() => setIssueModalVisible(true)}
                activeOpacity={0.8}
              >
                <Ionicons name="warning" size={14} color="#fff" />
                <Text style={styles.addSmallBtnText}>Report Issue</Text>
              </TouchableOpacity>
            </View>

            {issues.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="checkmark-circle-outline" size={40} color="#2ECC71" />
                <Text style={styles.emptyCardTitle}>No Issues Reported</Text>
                <Text style={styles.emptyCardSub}>Project is running smoothly without site blocks.</Text>
              </View>
            ) : (
              issues.map((issue) => (
                <View key={issue._id} style={styles.issueCard}>
                  <View style={styles.issueHeader}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.issueId}>{issue.issueId}</Text>
                      <Text style={styles.issueTitle}>{issue.title}</Text>
                    </View>
                    <View
                      style={[
                        styles.issueStatusTag,
                        issue.status === 'Resolved' || issue.status === 'Closed'
                          ? styles.statusCompleted
                          : styles.statusInProgress,
                      ]}
                    >
                      <Text style={styles.issueStatusText}>{issue.status}</Text>
                    </View>
                  </View>

                  <Text style={styles.issueDesc}>{issue.description}</Text>

                  {issue.photo ? (
                    <Image source={{ uri: issue.photo }} style={styles.issuePhoto} />
                  ) : null}

                  <Text style={styles.issueReporter}>
                    Reported by: {issue.reportedByName} • Priority: {issue.priority}
                  </Text>

                  {isAdmin && issue.status !== 'Resolved' && (
                    <TouchableOpacity
                      style={styles.resolveBtn}
                      onPress={async () => {
                        try {
                          await projectApi.updateIssue(issue._id, { status: 'Resolved' });
                          loadProjectData();
                          Alert.alert('Success', 'Issue marked as resolved.');
                        } catch (err: any) {
                          Alert.alert('Error', 'Failed to resolve issue.');
                        }
                      }}
                    >
                      <Text style={styles.resolveBtnText}>Mark Resolved</Text>
                    </TouchableOpacity>
                  )}
                </View>
              ))
            )}
          </View>
        )}

        {/* ========================================================================= */}
        {/* 7. TIMELINE TAB */}
        {/* ========================================================================= */}
        {activeTab === 'timeline' && (
          <View style={styles.tabContent}>
            <Text style={styles.sectionHeaderTitle}>Project Activity History</Text>
            {timeline.length === 0 ? (
              <Text style={styles.emptyCardSub}>No activity recorded yet.</Text>
            ) : (
              timeline.map((log, idx) => (
                <View key={log._id || idx} style={styles.timelineItem}>
                  <View style={styles.timelineDot} />
                  <View style={styles.timelineBody}>
                    <Text style={styles.timelineTitle}>{log.description || log.action}</Text>
                    <Text style={styles.timelineUser}>
                      {log.userName} ({log.userRole}) • {new Date(log.createdAt).toLocaleDateString('en-IN', {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </Text>
                  </View>
                </View>
              ))
            )}
          </View>
        )}

        {/* ========================================================================= */}
        {/* 8. SITE ATTENDANCE TAB (ADMIN ONLY) */}
        {/* ========================================================================= */}
        {activeTab === 'attendance' && isAdmin && (
          <View style={styles.tabContent}>
            <Text style={styles.sectionHeaderTitle}>Site Check-In Records</Text>
            {siteAttendance.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="location-outline" size={40} color="#bbb" />
                <Text style={styles.emptyCardTitle}>No Site Check-Ins</Text>
                <Text style={styles.emptyCardSub}>Site check-ins will appear here when employees mark attendance for this project.</Text>
              </View>
            ) : (
              siteAttendance.map((rec) => (
                <View key={rec._id} style={styles.attItemCard}>
                  {rec.checkInSelfie ? (
                    <Image
                      source={buildImageSource(rec.checkInSelfie)}
                      style={styles.attSelfieImg}
                    />
                  ) : (
                    <View style={styles.attSelfiePlaceholder}>
                      <Ionicons name="person" size={20} color="#999" />
                    </View>
                  )}
                  <View style={{ flex: 1, marginHorizontal: 10 }}>
                    <Text style={styles.attEmpName}>
                      {rec.userId?.name || 'Employee'} {rec.userId?.employeeId ? `(${rec.userId.employeeId})` : ''}
                    </Text>
                    <Text style={styles.attDateText}>
                      {rec.date} • In: {rec.checkInTime ? new Date(rec.checkInTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'}
                      {rec.checkOutTime ? ` | Out: ${new Date(rec.checkOutTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}
                    </Text>
                    {rec.checkInLocation?.address ? (
                      <Text style={{ fontSize: 11, color: '#64748B' }} numberOfLines={1}>
                        📍 {rec.checkInLocation.address}
                      </Text>
                    ) : null}
                    <Text style={styles.attStatusText}>Status: {rec.status}</Text>
                  </View>
                </View>
              ))
            )}
          </View>
        )}
      </ScrollView>

      {/* ── CREATE TASK MODAL ── */}
      <Modal visible={taskModalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Create Project Task</Text>
              <TouchableOpacity onPress={() => setTaskModalVisible(false)}>
                <Ionicons name="close" size={24} color="#333" />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={styles.formContainer}>
              <Text style={styles.inputLabel}>Task Name *</Text>
              <TextInput style={styles.input} placeholder="e.g. Kitchen Cabinet Framing" value={taskName} onChangeText={setTaskName} />

              <Text style={styles.inputLabel}>Assign Employee *</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginVertical: 6 }}>
                {(project.assignedTeam && project.assignedTeam.length > 0 ? project.assignedTeam : allEmployees).map((emp: any) => {
                  const empId = emp.userId || emp._id;
                  return (
                    <TouchableOpacity
                      key={empId}
                      style={[styles.chipSelect, taskAssignee === empId && styles.chipSelectActive]}
                      onPress={() => setTaskAssignee(empId)}
                    >
                      <Text style={[styles.chipSelectText, taskAssignee === empId && styles.chipSelectTextActive]}>
                        {emp.name} ({emp.role || 'Member'})
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              <Text style={styles.inputLabel}>Priority</Text>
              <View style={styles.priorityRow}>
                {(['Low', 'Medium', 'High', 'Urgent'] as const).map((p) => (
                  <TouchableOpacity
                    key={p}
                    style={[styles.priorityBtn, taskPriority === p && styles.priorityBtnActive]}
                    onPress={() => setTaskPriority(p)}
                  >
                    <Text style={[styles.priorityBtnText, taskPriority === p && styles.priorityBtnTextActive]}>{p}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.inputLabel}>Due Date</Text>
              <TextInput style={styles.input} placeholder="YYYY-MM-DD" value={taskDueDate} onChangeText={setTaskDueDate} />

              <Text style={styles.inputLabel}>Description</Text>
              <TextInput
                style={[styles.input, { height: 60, textAlignVertical: 'top' }]}
                multiline
                placeholder="Scope of this task..."
                value={taskDesc}
                onChangeText={setTaskDesc}
              />

              <TouchableOpacity style={styles.submitBtn} onPress={handleCreateTask} disabled={submitting}>
                {submitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitBtnText}>Create Task</Text>}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ── UPDATE TASK PROGRESS MODAL ── */}
      <Modal visible={!!updateTaskModal} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Update Task Progress</Text>
              <TouchableOpacity onPress={() => setUpdateTaskModal(null)}>
                <Ionicons name="close" size={24} color="#333" />
              </TouchableOpacity>
            </View>

            {updateTaskModal && (
              <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                <View style={styles.formContainer}>
                  <Text style={styles.taskModalTitle}>{updateTaskModal.name}</Text>

                  {/* Super Admin / Admin Assigned Attachments & Documents */}
                  {((updateTaskModal.attachments && updateTaskModal.attachments.length > 0) || updateTaskModal.pdfUrl) && (
                    <View style={styles.adminAttachmentsBox}>
                      <View style={styles.adminAttachmentsHeader}>
                        <Ionicons name="document-attach-outline" size={16} color={THEME.colors.primary} />
                        <Text style={styles.adminAttachmentsTitle}>Assigned by Superadmin / Admin:</Text>
                      </View>

                      {updateTaskModal.pdfUrl && (
                        <TouchableOpacity
                          style={styles.attachedDocBtn}
                          onPress={() =>
                            handleOpenAttachment({
                              fileUrl: updateTaskModal.pdfUrl,
                              mimeType: 'application/pdf',
                              originalName: 'Task_Document.pdf',
                            })
                          }
                          disabled={!!openingFileId}
                        >
                          {openingFileId ? (
                            <ActivityIndicator size="small" color="#fff" />
                          ) : (
                            <Ionicons name="document-text" size={16} color="#fff" />
                          )}
                          <Text style={styles.attachedDocBtnText}>
                            {openingFileId ? 'Opening PDF...' : 'View Attached Document (PDF)'}
                          </Text>
                        </TouchableOpacity>
                      )}

                      {updateTaskModal.attachments && updateTaskModal.attachments.length > 0 && (
                        <View style={{ gap: 6, marginTop: 4 }}>
                          {updateTaskModal.attachments.map((att: any, idx: number) => {
                            const isImg =
                              (att.fileType || att.mimeType || '').startsWith('image/') ||
                              /\.(jpg|jpeg|png|webp|gif)$/i.test(att.originalName || att.fileName || '');
                            const fullUrl = getFullAttachmentUrl(att.url || att.fileUrl || att.driveUrl);
                            return (
                              <View key={att._id || idx} style={styles.attachmentItemRow}>
                                {isImg && fullUrl ? (
                                  <TouchableOpacity onPress={() => setPreviewImageUrl(fullUrl)}>
                                    <Image source={buildImageSource(fullUrl)} style={styles.attachmentThumbSmall} />
                                  </TouchableOpacity>
                                ) : (
                                  <Ionicons name="document-outline" size={18} color="#555" />
                                )}
                                <Text style={styles.attachmentItemName} numberOfLines={1}>
                                  {att.originalName || att.fileName || `Attachment #${idx + 1}`}
                                </Text>
                                {fullUrl ? (
                                  <TouchableOpacity
                                    style={styles.viewFileBtn}
                                    onPress={() =>
                                      isImg ? setPreviewImageUrl(fullUrl) : handleOpenAttachment(att)
                                    }
                                  >
                                    <Text style={styles.viewFileBtnText}>{isImg ? 'View' : 'Open'}</Text>
                                  </TouchableOpacity>
                                ) : null}
                              </View>
                            );
                          })}
                        </View>
                      )}
                    </View>
                  )}

                  <Text style={styles.inputLabel}>Progress (0 - 100%):</Text>
                  <TextInput
                    style={styles.input}
                    keyboardType="numeric"
                    value={taskProgress}
                    onChangeText={setTaskProgress}
                  />

                  <Text style={styles.inputLabel}>Status:</Text>
                  <View style={styles.priorityRow}>
                    {['Pending', 'In Progress', 'On Hold', 'Completed'].map((st) => (
                      <TouchableOpacity
                        key={st}
                        style={[styles.priorityBtn, taskStatus === st && styles.priorityBtnActive]}
                        onPress={() => {
                          setTaskStatus(st);
                          if (st === 'Completed') setTaskProgress('100');
                        }}
                      >
                        <Text style={[styles.priorityBtnText, taskStatus === st && styles.priorityBtnTextActive]}>{st}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>

                  <Text style={styles.inputLabel}>Work Done / Comment:</Text>
                  <TextInput
                    style={[styles.input, { height: 60, textAlignVertical: 'top' }]}
                    multiline
                    placeholder="e.g. Completed kitchen base cabinet framing..."
                    value={taskComment}
                    onChangeText={setTaskComment}
                  />

                  {/* Upload Images / Camera Proof Option */}
                  <View style={styles.uploadSectionBox}>
                    <Text style={styles.inputLabel}>📸 Upload Images / Proof of Work:</Text>
                    <View style={styles.uploadBtnRow}>
                      <TouchableOpacity
                        style={styles.uploadProofBtn}
                        onPress={handlePickCamera}
                        activeOpacity={0.8}
                      >
                        <Ionicons name="camera" size={18} color="#fff" />
                        <Text style={styles.uploadProofBtnText}>Take Photo</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={[styles.uploadProofBtn, { backgroundColor: '#374151' }]}
                        onPress={handlePickGallery}
                        activeOpacity={0.8}
                      >
                        <Ionicons name="images" size={18} color="#fff" />
                        <Text style={styles.uploadProofBtnText}>From Gallery</Text>
                      </TouchableOpacity>
                    </View>

                    {/* Horizontal preview strip of selected photos */}
                    {taskModalImages.length > 0 && (
                      <View style={styles.previewStripContainer}>
                        <Text style={styles.previewCountText}>
                          {taskModalImages.length} photo{taskModalImages.length > 1 ? 's' : ''} attached:
                        </Text>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.previewScroll}>
                          {taskModalImages.map((uri, idx) => (
                            <View key={uri + idx} style={styles.previewThumbWrap}>
                              <TouchableOpacity onPress={() => setPreviewImageUrl(uri)}>
                                <Image source={{ uri }} style={styles.previewThumbImg} />
                              </TouchableOpacity>
                              <TouchableOpacity
                                style={styles.removeThumbBadge}
                                onPress={() => handleRemoveTaskImage(idx)}
                                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                              >
                                <Ionicons name="close-circle" size={20} color="#DC2626" />
                              </TouchableOpacity>
                            </View>
                          ))}
                        </ScrollView>
                      </View>
                    )}
                  </View>

                  <TouchableOpacity style={styles.submitBtn} onPress={handleUpdateTask} disabled={submitting}>
                    {submitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitBtnText}>Save Update</Text>}
                  </TouchableOpacity>
                </View>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      {/* Full Size Image Preview Modal */}
      <Modal visible={!!previewImageUrl} transparent animationType="fade">
        <View style={styles.previewFullOverlay}>
          <TouchableOpacity
            style={styles.previewFullCloseBtn}
            onPress={() => setPreviewImageUrl(null)}
          >
            <Ionicons name="close" size={28} color="#fff" />
          </TouchableOpacity>
          {previewImageUrl && (
            <Image
              source={buildImageSource(previewImageUrl)}
              style={styles.previewFullImage}
              resizeMode="contain"
            />
          )}
        </View>
      </Modal>

      {/* ── UPLOAD PHOTO MODAL ── */}
      <Modal visible={photoModalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Upload Progress Photo</Text>
              <TouchableOpacity onPress={() => setPhotoModalVisible(false)}>
                <Ionicons name="close" size={24} color="#333" />
              </TouchableOpacity>
            </View>

            <View style={styles.formContainer}>
              <View style={styles.uploadBtnRow}>
                <TouchableOpacity
                  style={styles.uploadProofBtn}
                  onPress={async () => {
                    const a = await pickSingleImageAsset(true);
                    if (a) setPhotoAssets((prev) => [...prev, a].slice(0, 10));
                  }}
                >
                  <Ionicons name="camera" size={18} color="#fff" />
                  <Text style={styles.uploadProofBtnText}>Camera</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.uploadProofBtn, { backgroundColor: '#374151' }]}
                  onPress={async () => {
                    try {
                      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
                      if (!perm.granted) {
                        Alert.alert('Permission Required', 'Gallery permission is needed.');
                        return;
                      }
                      const res = await ImagePicker.launchImageLibraryAsync({
                        mediaTypes: ['images'],
                        allowsMultipleSelection: true,
                        selectionLimit: 10,
                        quality: 0.75,
                      });
                      if (!res.canceled && res.assets?.length) {
                        const picked = res.assets.map((asset, idx) => ({
                          uri: asset.uri,
                          name: asset.fileName || `site_photo_${Date.now()}_${idx}.jpg`,
                          mimeType: asset.mimeType || 'image/jpeg',
                        }));
                        setPhotoAssets((prev) => [...prev, ...picked].slice(0, 10));
                      }
                    } catch {
                      Alert.alert('Error', 'Could not select photos.');
                    }
                  }}
                >
                  <Ionicons name="images" size={18} color="#fff" />
                  <Text style={styles.uploadProofBtnText}>Gallery (Multi)</Text>
                </TouchableOpacity>
              </View>
              {photoAssets.length > 0 && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
                  {photoAssets.map((a, idx) => (
                    <View key={`${a.uri}-${idx}`} style={{ position: 'relative', marginRight: 8 }}>
                      <Image source={{ uri: a.uri }} style={{ width: 60, height: 60, borderRadius: 8 }} />
                      <TouchableOpacity
                        onPress={() => setPhotoAssets((prev) => prev.filter((_, i) => i !== idx))}
                        style={{ position: 'absolute', top: -6, right: -6, backgroundColor: '#fff', borderRadius: 10 }}
                      >
                        <Ionicons name="close-circle" size={18} color="#DC2626" />
                      </TouchableOpacity>
                    </View>
                  ))}
                </ScrollView>
              )}

              <Text style={styles.inputLabel}>Or Photo URL / Link</Text>
              <TextInput
                style={styles.input}
                placeholder="https://..."
                value={photoUrl}
                onChangeText={setPhotoUrl}
              />

              <Text style={styles.inputLabel}>Description</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Master Bedroom Wardrobe Laminate installed"
                value={photoDesc}
                onChangeText={setPhotoDesc}
              />

              <TouchableOpacity style={styles.submitBtn} onPress={handleUploadPhoto} disabled={submitting}>
                {submitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitBtnText}>Upload Photo</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ── UPLOAD DOCUMENT MODAL ── */}
      <Modal visible={fileModalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Upload Project Document</Text>
              <TouchableOpacity onPress={() => setFileModalVisible(false)}>
                <Ionicons name="close" size={24} color="#333" />
              </TouchableOpacity>
            </View>

            <View style={styles.formContainer}>
              <Text style={styles.inputLabel}>Document Name *</Text>
              <TextInput style={styles.input} placeholder="e.g. Electrical Layout Drawing Rev 2" value={fileName} onChangeText={setFileName} />

              <TouchableOpacity
                style={[styles.uploadProofBtn, { backgroundColor: '#374151', marginBottom: 8 }]}
                onPress={async () => {
                  const a = await pickSingleImageAsset(false);
                  if (a) {
                    setFileAsset(a);
                    if (!fileName.trim()) setFileName(a.name);
                  }
                }}
              >
                <Ionicons name="cloud-upload-outline" size={18} color="#fff" />
                <Text style={styles.uploadProofBtnText}>Pick Site Drawing / Image</Text>
              </TouchableOpacity>
              {fileAsset ? (
                <Text style={{ fontSize: 12, color: '#15803D', marginBottom: 8 }}>
                  ✅ Selected: {fileAsset.name} (uploads to Google Drive)
                </Text>
              ) : null}

              <Text style={styles.inputLabel}>Or Document URL</Text>
              <TextInput style={styles.input} placeholder="https://..." value={fileUrl} onChangeText={setFileUrl} />

              <Text style={styles.inputLabel}>Category</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginVertical: 6 }}>
                {['Design', 'Drawing', 'Quotation', 'Measurement', 'Material', 'Invoice', 'Client Document', 'Other'].map((cat) => (
                  <TouchableOpacity
                    key={cat}
                    style={[styles.chipSelect, fileCategory === cat && styles.chipSelectActive]}
                    onPress={() => setFileCategory(cat)}
                  >
                    <Text style={[styles.chipSelectText, fileCategory === cat && styles.chipSelectTextActive]}>{cat}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <TouchableOpacity style={styles.submitBtn} onPress={handleUploadFile} disabled={submitting}>
                {submitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitBtnText}>Upload Document</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ── REPORT ISSUE MODAL ── */}
      <Modal visible={issueModalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Report Site Issue</Text>
              <TouchableOpacity onPress={() => setIssueModalVisible(false)}>
                <Ionicons name="close" size={24} color="#333" />
              </TouchableOpacity>
            </View>

            <View style={styles.formContainer}>
              <Text style={styles.inputLabel}>Issue Title *</Text>
              <TextInput style={styles.input} placeholder="e.g. Material not delivered on site" value={issueTitle} onChangeText={setIssueTitle} />

              <Text style={styles.inputLabel}>Priority</Text>
              <View style={styles.priorityRow}>
                {(['Low', 'Medium', 'High', 'Urgent'] as const).map((p) => (
                  <TouchableOpacity
                    key={p}
                    style={[styles.priorityBtn, issuePriority === p && styles.priorityBtnActive]}
                    onPress={() => setIssuePriority(p)}
                  >
                    <Text style={[styles.priorityBtnText, issuePriority === p && styles.priorityBtnTextActive]}>{p}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.inputLabel}>Description *</Text>
              <TextInput
                style={[styles.input, { height: 70, textAlignVertical: 'top' }]}
                multiline
                placeholder="Details of the site issue or blocker..."
                value={issueDesc}
                onChangeText={setIssueDesc}
              />

              <TouchableOpacity
                style={[styles.uploadProofBtn, { backgroundColor: '#374151', marginBottom: 8 }]}
                onPress={async () => {
                  const a = await pickSingleImageAsset(true);
                  if (a) setIssuePhotoAsset(a);
                }}
              >
                <Ionicons name="camera" size={18} color="#fff" />
                <Text style={styles.uploadProofBtnText}>Capture Issue Photo (Drive)</Text>
              </TouchableOpacity>
              {issuePhotoAsset ? (
                <Text style={{ fontSize: 12, color: '#15803D', marginBottom: 8 }}>
                  ✅ Selected: {issuePhotoAsset.name}
                </Text>
              ) : null}

              <Text style={styles.inputLabel}>Or Photo URL (Optional)</Text>
              <TextInput style={styles.input} placeholder="https://..." value={issuePhoto} onChangeText={setIssuePhoto} />

              <TouchableOpacity style={[styles.submitBtn, { backgroundColor: '#E74C3C' }]} onPress={handleReportIssue} disabled={submitting}>
                {submitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitBtnText}>Submit Issue</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ── ASSIGN TEAM MEMBER MODAL (ADMIN) ── */}
      <Modal visible={teamModalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Assign Team Member</Text>
              <TouchableOpacity onPress={() => setTeamModalVisible(false)}>
                <Ionicons name="close" size={24} color="#333" />
              </TouchableOpacity>
            </View>

            <View style={styles.formContainer}>
              <Text style={styles.inputLabel}>Select Employee *</Text>
              <ScrollView style={{ maxHeight: 150 }}>
                {allEmployees.map((emp: any) => (
                  <TouchableOpacity
                    key={emp._id}
                    style={[styles.memberSelectRow, selectedEmpId === emp._id && styles.memberSelectRowActive]}
                    onPress={() => setSelectedEmpId(emp._id)}
                  >
                    <Text style={[styles.memberNameSelect, selectedEmpId === emp._id && styles.memberNameSelectActive]}>
                      {emp.name} ({emp.designation || 'Staff'})
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <Text style={styles.inputLabel}>Project Role</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginVertical: 6 }}>
                {['Designer', 'Site Engineer', 'Supervisor', 'Carpenter/Execution', 'Project Manager', 'Quality Auditor'].map((r) => (
                  <TouchableOpacity
                    key={r}
                    style={[styles.chipSelect, selectedRole === r && styles.chipSelectActive]}
                    onPress={() => setSelectedRole(r)}
                  >
                    <Text style={[styles.chipSelectText, selectedRole === r && styles.chipSelectTextActive]}>{r}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <TouchableOpacity style={styles.submitBtn} onPress={handleAssignTeam} disabled={submitting}>
                {submitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitBtnText}>Assign Member</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: THEME.colors.background },
  centerRoot: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#fff' },
  loadingText: { marginTop: 10, color: '#666', fontSize: 14 },
  notFoundTitle: { fontSize: 16, fontWeight: '700', color: '#444', marginTop: 10 },
  backBtn: { marginTop: 14, backgroundColor: THEME.colors.primary, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 8 },
  backBtnText: { color: '#fff', fontWeight: '700' },

  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  backIconBtn: { padding: 4 },
  topBarSub: { fontSize: 11, fontWeight: '700', color: THEME.colors.primary },
  topBarTitle: { fontSize: 16, fontWeight: '700', color: '#111' },
  statusTag: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6 },
  statusTagCompleted: { backgroundColor: 'rgba(46,204,113,0.15)' },
  statusTagProgress: { backgroundColor: 'rgba(52,152,219,0.15)' },
  statusTagDefault: { backgroundColor: 'rgba(230,126,34,0.15)' },
  statusTagText: { fontSize: 11, fontWeight: '700', color: '#333' },

  tabsContainer: { backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#eee' },
  tabsScroll: { paddingHorizontal: 12, paddingVertical: 8, gap: 6 },
  tabBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#F7F7F9',
  },
  tabBtnActive: { backgroundColor: 'rgba(200,16,46,0.1)' },
  tabBtnText: { fontSize: 12, color: '#666', fontWeight: '600' },
  tabBtnTextActive: { color: THEME.colors.primary, fontWeight: '700' },

  scroll: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 60 },
  tabContent: { gap: 14 },

  infoCard: { backgroundColor: '#fff', borderRadius: 14, padding: 16, borderWidth: 1, borderColor: '#eee' },
  infoHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  cardHeaderTitle: { fontSize: 15, fontWeight: '700', color: '#111' },
  progressPercent: { fontSize: 16, fontWeight: '800', color: THEME.colors.primary },
  progressBg: { height: 8, backgroundColor: '#EAEAEA', borderRadius: 4, overflow: 'hidden', marginVertical: 6 },
  progressFill: { height: 8, backgroundColor: THEME.colors.primary, borderRadius: 4 },
  datesRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  dateLabel: { fontSize: 12, color: '#777' },
  dateVal: { fontWeight: '700', color: '#333' },

  financialCard: { backgroundColor: '#1C1C1E', borderRadius: 14, padding: 16 },
  financialTitle: { fontSize: 15, fontWeight: '700', color: '#fff' },
  adminBadge: { backgroundColor: THEME.colors.primary, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  adminBadgeText: { color: '#fff', fontSize: 10, fontWeight: '700' },
  finGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 12 },
  finItem: { flex: 1, minWidth: 135, backgroundColor: '#2C2C2E', padding: 12, borderRadius: 10 },
  finLabel: { fontSize: 11, color: '#aaa', fontWeight: '500' },
  finVal: { fontSize: 16, fontWeight: '800', color: '#fff', marginTop: 4 },

  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#f9f9f9' },
  detailLabel: { fontSize: 13, color: '#777', width: 90 },
  detailVal: { fontSize: 13, color: '#111', fontWeight: '500', flex: 1 },
  descText: { fontSize: 13, color: '#555', lineHeight: 19, marginTop: 6 },

  sectionTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  sectionHeaderTitle: { fontSize: 16, fontWeight: '700', color: '#111' },
  addSmallBtn: {
    backgroundColor: THEME.colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  addSmallBtnText: { color: '#fff', fontSize: 12, fontWeight: '700' },

  // Tasks
  taskCard: { backgroundColor: '#fff', borderRadius: 12, padding: 14, borderWidth: 1, borderColor: '#eee' },
  taskCardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  taskIdLabel: { fontSize: 10, fontWeight: '700', color: THEME.colors.primary },
  taskTitle: { fontSize: 14, fontWeight: '700', color: '#111', marginTop: 2 },
  taskPriorityTag: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  priorityHigh: { backgroundColor: 'rgba(231,76,60,0.15)' },
  priorityMedium: { backgroundColor: 'rgba(241,196,15,0.2)' },
  priorityText: { fontSize: 10, fontWeight: '700', color: '#333' },
  taskDesc: { fontSize: 12, color: '#666', marginVertical: 6 },
  taskAssigneeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  assigneeText: { fontSize: 12, color: '#666' },
  dueDateText: { fontSize: 11, color: '#E67E22', fontWeight: '600' },
  taskFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#f2f2f2' },
  taskProgressRow: { flex: 1, marginRight: 12 },
  taskProgressBg: { height: 6, backgroundColor: '#EAEAEA', borderRadius: 3, overflow: 'hidden' },
  taskProgressFill: { height: 6, backgroundColor: THEME.colors.primary, borderRadius: 3 },
  taskProgressText: { fontSize: 11, color: '#555', marginTop: 4, fontWeight: '600' },
  taskUpdateBtn: { backgroundColor: THEME.colors.primary, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6 },
  taskUpdateBtnText: { color: '#fff', fontSize: 11, fontWeight: '700' },

  // Team
  pmCard: { backgroundColor: '#FAF9F6', borderRadius: 12, padding: 14, borderWidth: 1, borderColor: '#ddd', marginBottom: 8 },
  pmBadge: { alignSelf: 'flex-start', backgroundColor: '#34495E', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 4, marginBottom: 6 },
  pmBadgeText: { color: '#fff', fontSize: 9, fontWeight: '800' },
  pmName: { fontSize: 15, fontWeight: '700', color: '#111' },
  pmContact: { fontSize: 12, color: '#666', marginTop: 2 },
  teamMemberCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#eee',
    gap: 12,
  },
  memberAvatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(200,16,46,0.1)', justifyContent: 'center', alignItems: 'center' },
  memberAvatarText: { fontSize: 18, fontWeight: 'bold', color: THEME.colors.primary },
  memberName: { fontSize: 14, fontWeight: '700', color: '#111' },
  memberRoleTag: { alignSelf: 'flex-start', backgroundColor: '#EBF5FB', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, marginVertical: 3 },
  memberRoleText: { color: '#2980B9', fontSize: 10, fontWeight: '700' },
  memberPhone: { fontSize: 11, color: '#888' },

  // Photos
  photosGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10 },
  photoItemCard: { width: '48%', position: 'relative', backgroundColor: '#fff', borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: '#eee' },
  photoImg: { width: '100%', height: 115 },
  photoMeta: { padding: 8 },
  photoDesc: { fontSize: 11, fontWeight: '600', color: '#222' },
  photoUploader: { fontSize: 9, color: '#888', marginTop: 4 },

  // Files
  fileCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 12, padding: 12, borderWidth: 1, borderColor: '#eee' },
  fileIconWrap: { width: 40, height: 40, borderRadius: 8, backgroundColor: '#FAF9F6', justifyContent: 'center', alignItems: 'center' },
  fileName: { fontSize: 13, fontWeight: '700', color: '#111' },
  fileCatTag: { alignSelf: 'flex-start', backgroundColor: '#eee', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, marginTop: 4 },
  fileCatText: { fontSize: 10, color: '#555', fontWeight: '600' },

  // Issues
  issueCard: { backgroundColor: '#fff', borderRadius: 12, padding: 14, borderWidth: 1, borderColor: '#eee' },
  issueHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  issueId: { fontSize: 10, fontWeight: '700', color: '#E74C3C' },
  issueTitle: { fontSize: 14, fontWeight: '700', color: '#111', marginTop: 2 },
  issueStatusTag: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  issueStatusText: { fontSize: 11, fontWeight: '700', color: '#333' },
  statusCompleted: { backgroundColor: 'rgba(46,204,113,0.15)' },
  statusInProgress: { backgroundColor: 'rgba(230,126,34,0.15)' },
  issueDesc: { fontSize: 12, color: '#555', marginVertical: 6 },
  issuePhoto: { width: '100%', height: 120, borderRadius: 8, marginVertical: 6 },
  issueReporter: { fontSize: 11, color: '#888', marginTop: 4 },
  resolveBtn: { alignSelf: 'flex-end', backgroundColor: '#2ECC71', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6, marginTop: 8 },
  resolveBtnText: { color: '#fff', fontSize: 11, fontWeight: '700' },

  // Timeline
  timelineItem: { flexDirection: 'row', gap: 12, paddingBottom: 16 },
  timelineDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: THEME.colors.primary, marginTop: 4 },
  timelineBody: { flex: 1, backgroundColor: '#fff', padding: 12, borderRadius: 10, borderWidth: 1, borderColor: '#eee' },
  timelineTitle: { fontSize: 13, fontWeight: '600', color: '#222' },
  timelineUser: { fontSize: 11, color: '#888', marginTop: 4 },

  // Site Attendance
  attItemCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#eee' },
  attSelfieImg: { width: 46, height: 46, borderRadius: 23 },
  attSelfiePlaceholder: { width: 46, height: 46, borderRadius: 23, backgroundColor: '#eee', justifyContent: 'center', alignItems: 'center' },
  attEmpName: { fontSize: 14, fontWeight: '700', color: '#111' },
  attDateText: { fontSize: 11, color: '#666', marginTop: 2 },
  attStatusText: { fontSize: 11, color: THEME.colors.primary, fontWeight: '600' },

  // Empty state
  emptyCard: { alignItems: 'center', paddingVertical: 32, gap: 6 },
  emptyCardTitle: { fontSize: 14, fontWeight: '700', color: '#444' },
  emptyCardSub: { fontSize: 12, color: '#888', textAlign: 'center', paddingHorizontal: 20 },

  // Modal styles
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, maxHeight: '85%' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#eee', paddingBottom: 10 },
  modalTitle: { fontSize: 16, fontWeight: '700', color: '#111' },
  formContainer: { gap: 8, paddingTop: 10 },
  inputLabel: { fontSize: 12, fontWeight: '600', color: '#444', marginTop: 4 },
  input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, fontSize: 13, backgroundColor: '#fafafa' },
  taskModalTitle: { fontSize: 15, fontWeight: '700', color: THEME.colors.primary, marginBottom: 6 },
  chipSelect: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: '#f0f0f0', marginRight: 6 },
  chipSelectActive: { backgroundColor: THEME.colors.primary },
  chipSelectText: { fontSize: 11, color: '#444', fontWeight: '500' },
  chipSelectTextActive: { color: '#fff', fontWeight: '700' },
  priorityRow: { flexDirection: 'row', gap: 6 },
  priorityBtn: { flex: 1, paddingVertical: 8, borderRadius: 6, borderWidth: 1, borderColor: '#ddd', alignItems: 'center', backgroundColor: '#f8f8f8' },
  priorityBtnActive: { backgroundColor: THEME.colors.primary, borderColor: THEME.colors.primary },
  priorityBtnText: { fontSize: 11, color: '#444', fontWeight: '500' },
  priorityBtnTextActive: { color: '#fff', fontWeight: '700' },
  submitBtn: { backgroundColor: THEME.colors.primary, paddingVertical: 12, borderRadius: 8, alignItems: 'center', marginTop: 12 },
  submitBtnText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  memberSelectRow: { paddingVertical: 8, paddingHorizontal: 10, borderBottomWidth: 1, borderBottomColor: '#eee' },
  memberSelectRowActive: { backgroundColor: 'rgba(200,16,46,0.08)' },
  memberNameSelect: { fontSize: 13, color: '#333' },
  memberNameSelectActive: { fontWeight: '700', color: THEME.colors.primary },

  // Superadmin / Admin attachments
  adminAttachmentsBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginVertical: 4,
  },
  adminAttachmentsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  adminAttachmentsTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.colors.primary,
  },
  attachedDocBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginVertical: 6,
    padding: 10,
    backgroundColor: THEME.colors.primary,
    borderRadius: 8,
  },
  attachedDocBtnText: {
    fontSize: 13,
    color: '#fff',
    fontWeight: '700',
  },
  attachmentItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#fff',
    padding: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#EDF2F7',
  },
  attachmentThumbSmall: {
    width: 32,
    height: 32,
    borderRadius: 4,
    backgroundColor: '#eee',
  },
  attachmentItemName: {
    flex: 1,
    fontSize: 11,
    color: '#334155',
    fontWeight: '500',
  },
  viewFileBtn: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
    backgroundColor: '#F1F5F9',
  },
  viewFileBtnText: {
    fontSize: 10,
    color: THEME.colors.primary,
    fontWeight: '700',
  },

  // Upload Images / Camera Proof Box
  uploadSectionBox: {
    marginTop: 6,
    backgroundColor: '#FAFAFA',
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  uploadBtnRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  uploadProofBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    backgroundColor: THEME.colors.primary,
    borderRadius: 8,
  },
  uploadProofBtnText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '700',
  },
  previewStripContainer: {
    marginTop: 10,
  },
  previewCountText: {
    fontSize: 11,
    color: '#4B5563',
    fontWeight: '600',
    marginBottom: 6,
  },
  previewScroll: {
    flexDirection: 'row',
  },
  previewThumbWrap: {
    position: 'relative',
    marginRight: 10,
  },
  previewThumbImg: {
    width: 68,
    height: 68,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  removeThumbBadge: {
    position: 'absolute',
    top: -6,
    right: -6,
    backgroundColor: '#fff',
    borderRadius: 10,
  },

  // Full Screen Preview Modal
  previewFullOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  previewFullCloseBtn: {
    position: 'absolute',
    top: 50,
    right: 20,
    zIndex: 99,
    padding: 8,
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: 20,
  },
  previewFullImage: {
    width: '95%',
    height: '80%',
  },
});
