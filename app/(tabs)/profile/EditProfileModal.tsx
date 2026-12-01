import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Modal, ScrollView, Platform, Image } from 'react-native';
import { YStack, XStack, Text, Button, View, Spinner } from 'tamagui';
import { Input } from '../../../src/components/AppInput';
import { THEME } from '../../../src/constants/theme';
import { Profile } from '../../../src/types/database';
import { ACTIVITY_LEVELS } from '../../../src/utils/nutrition';
import { analyzeGoalWithAI, GoalAIAnalysis } from '../../../src/services/goalAIService';
import { upsertProfile } from '../../../src/services/profileService';
import { addWeightRecord } from '../../../src/services/supabase';
import { useAppModal } from '../../../src/components/ModalProvider';

export type EditProfileSection = 'personal' | 'goal';

interface EditProfileModalProps {
  visible: boolean;
  onClose: () => void;
  profile: Profile | null;
  userId: string;
  onSuccess: (updatedProfile: Profile) => void;
  initialSection?: EditProfileSection;
  onPressChangeAvatar?: () => void;
  isUploadingAvatar?: boolean;
}

const parseStrictNumber = (raw: string): number | null => {
  const normalized = raw.trim().replace(',', '.');
  if (!normalized) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
};

const requiresScheduleAdjustment = (analysis: GoalAIAnalysis): boolean =>
  analysis.feasibilityLevel === 'hazardous' ||
  !analysis.isSafeCalorie ||
  (analysis.goalType === 'Tăng cân' && analysis.ratePerWeek > 0.6);

export const EditProfileModal: React.FC<EditProfileModalProps> = ({
  visible,
  onClose,
  profile,
  userId,
  onSuccess,
  initialSection = 'personal',
  onPressChangeAvatar,
  isUploadingAvatar = false,
}) => {
  const modal = useAppModal();
  const scrollViewRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const goalSectionY = useRef<number>(0);

  // Form state
  const [fullName, setFullName] = useState('');
  const [gender, setGender] = useState('Nam');
  const [age, setAge] = useState('25');
  const [height, setHeight] = useState('170');
  const [currentWeight, setCurrentWeight] = useState('65');
  const [targetWeight, setTargetWeight] = useState('60');
  const [activityLevel, setActivityLevel] = useState('Vận động nhẹ');
  const [goalType, setGoalType] = useState('Giảm cân');
  const [targetDays, setTargetDays] = useState('60');
  const [avatarPreviewError, setAvatarPreviewError] = useState(false);

  // UI state
  const [saving, setSaving] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    setAvatarPreviewError(false);
  }, [profile?.avatar_url]);

  // Điền dữ liệu khi mở modal hoặc profile thay đổi
  useEffect(() => {
    if (visible && profile) {
      setFullName(profile.full_name || '');
      setGender(profile.gender || 'Nam');
      setAge(profile.age ? String(profile.age) : '');
      setHeight(profile.height ? String(profile.height) : '');
      setCurrentWeight(profile.current_weight ? String(profile.current_weight) : '');
      setTargetWeight(profile.target_weight ? String(profile.target_weight) : '');
      setActivityLevel(profile.activity_level || 'Vận động nhẹ');
      setGoalType(profile.goal_type || 'Giữ cân');
      setTargetDays(profile.target_days ? String(profile.target_days) : '60');
      setValidationError(null);
    } else if (visible && !profile) {
      setFullName('');
      setGender('Nam');
      setAge('');
      setHeight('');
      setCurrentWeight('');
      setTargetWeight('');
      setActivityLevel('Vận động nhẹ');
      setGoalType('Giữ cân');
      setTargetDays('60');
      setValidationError(null);
    }
  }, [visible, profile]);

  // Cuộn tới đúng mục khi mở từ "Thông số cơ thể" hoặc "Hồ sơ sức khỏe"
  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => {
      if (initialSection === 'goal' && goalSectionY.current > 0) {
        scrollViewRef.current?.scrollTo({ y: Math.max(0, goalSectionY.current - 12), animated: true });
      } else {
        scrollViewRef.current?.scrollTo({ y: 0, animated: false });
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [visible, initialSection]);

  // Parse chặt chẽ để không bỏ sót ô rỗng
  const parsedAge = parseStrictNumber(age);
  const parsedHeight = parseStrictNumber(height);
  const parsedWeight = parseStrictNumber(currentWeight);
  const parsedTargetWeight = parseStrictNumber(targetWeight);
  const parsedTargetDays = parseStrictNumber(targetDays);

  // Đồng bộ loại mục tiêu hiển thị theo cân nặng hiện tại & mục tiêu
  useEffect(() => {
    if (parsedWeight === null || parsedTargetWeight === null) return;
    if (parsedTargetWeight < parsedWeight - 0.2) {
      setGoalType('Giảm cân');
    } else if (parsedTargetWeight > parsedWeight + 0.2) {
      setGoalType('Tăng cân');
    } else {
      setGoalType('Giữ cân');
    }
  }, [parsedWeight, parsedTargetWeight]);

  // Phân tích dinh dưỡng thời gian thực đồng nhất với tab Mục tiêu (goalAIService)
  const liveAnalysis = useMemo<GoalAIAnalysis | null>(() => {
    if (
      parsedWeight === null ||
      parsedTargetWeight === null ||
      parsedHeight === null ||
      parsedAge === null ||
      parsedTargetDays === null ||
      parsedWeight < 20 ||
      parsedWeight > 300 ||
      parsedTargetWeight < 20 ||
      parsedTargetWeight > 300 ||
      parsedHeight < 100 ||
      parsedHeight > 250 ||
      parsedAge < 13 ||
      parsedAge > 100 ||
      parsedTargetDays < 7 ||
      parsedTargetDays > 730
    ) {
      return null;
    }

    return analyzeGoalWithAI({
      currentWeight: parsedWeight,
      targetWeight: parsedTargetWeight,
      height: parsedHeight,
      age: Math.round(parsedAge),
      gender,
      activityLevel,
      targetDays: Math.round(parsedTargetDays),
    });
  }, [parsedWeight, parsedTargetWeight, parsedHeight, parsedAge, gender, activityLevel, parsedTargetDays]);

  const handleSelectGoalType = (type: string) => {
    setGoalType(type);
    if (type === 'Giữ cân' && parsedWeight !== null) {
      setTargetWeight(String(parsedWeight));
    }
  };

  // Validate chặt chẽ đồng bộ với validation.ts và goal.tsx
  const validate = (): string | null => {
    if (!fullName.trim()) {
      return 'Họ và tên không được để trống.';
    }

    if (parsedAge === null || !Number.isInteger(parsedAge) || parsedAge < 13 || parsedAge > 100) {
      return 'Độ tuổi phải là số nguyên từ 13 đến 100 tuổi.';
    }

    if (parsedHeight === null || parsedHeight < 100 || parsedHeight > 250) {
      return 'Chiều cao phải từ 100 cm đến 250 cm.';
    }

    if (parsedWeight === null || parsedWeight < 20 || parsedWeight > 300) {
      return 'Cân nặng hiện tại phải từ 20 kg đến 300 kg.';
    }

    if (parsedTargetWeight === null || parsedTargetWeight < 20 || parsedTargetWeight > 300) {
      return 'Cân nặng mục tiêu phải từ 20 kg đến 300 kg.';
    }

    if (
      parsedTargetDays === null ||
      !Number.isInteger(parsedTargetDays) ||
      parsedTargetDays < 7 ||
      parsedTargetDays > 730
    ) {
      return 'Thời gian đạt mục tiêu phải là số nguyên từ 7 đến 730 ngày.';
    }

    if (liveAnalysis && requiresScheduleAdjustment(liveAnalysis)) {
      const suggested = liveAnalysis.suggestedTargetDaysMin;
      return suggested
        ? `Tốc độ thay đổi cân nặng vượt ngưỡng an toàn. Hãy tăng thời hạn lên ít nhất ${suggested} ngày.`
        : 'Tốc độ thay đổi cân nặng vượt ngưỡng an toàn. Vui lòng kéo dài thời hạn mục tiêu.';
    }

    return null;
  };

  const handleSave = async () => {
    const errorMsg = validate();
    if (errorMsg || !liveAnalysis || parsedWeight === null || parsedTargetWeight === null || parsedHeight === null || parsedAge === null || parsedTargetDays === null) {
      const message = errorMsg || 'Vui lòng kiểm tra lại thông số đã nhập.';
      setValidationError(message);
      void modal.alert({
        type: 'warning',
        title: 'Lỗi nhập liệu',
        message,
      });
      return;
    }

    setValidationError(null);
    setSaving(true);

    try {
      const payload: Partial<Profile> & { id: string } = {
        id: userId,
        full_name: fullName.trim(),
        gender,
        age: Math.round(parsedAge),
        height: parsedHeight,
        current_weight: parsedWeight,
        target_weight: parsedTargetWeight,
        activity_level: activityLevel,
        goal_type: liveAnalysis.goalType,
        target_days: Math.round(parsedTargetDays),
        bmr: liveAnalysis.bmr,
        tdee: liveAnalysis.tdee,
        daily_calorie_goal: liveAnalysis.dailyCalorieTarget,
        avatar_url: profile?.avatar_url ?? null,
        subscription_tier: profile?.subscription_tier ?? null,
      };

      const { data, error } = await upsertProfile(payload);

      if (error) {
        const msg = error.message || 'Không thể cập nhật hồ sơ vào Supabase.';
        setValidationError(msg);
        void modal.alert({
          type: 'error',
          title: 'Lỗi cập nhật',
          message: msg,
        });
        return;
      }

      if (data) {
        // Đồng bộ lịch sử cân nặng nếu người dùng thay đổi cân nặng hiện tại
        const previousWeight = Number(profile?.current_weight || 0);
        if (Math.abs(parsedWeight - previousWeight) >= 0.05) {
          await addWeightRecord(userId, parsedWeight).catch(() => {});
        }

        onSuccess(data);
        onClose();
        void modal.alert({
          type: 'success',
          title: 'Thành công',
          message: 'Thông tin cá nhân & chỉ số dinh dưỡng đã được cập nhật!',
        });
      }
    } catch (err: any) {
      const msg = err?.message || 'Đã xảy ra lỗi không mong muốn.';
      setValidationError(msg);
      void modal.alert({
        type: 'error',
        title: 'Lỗi ngoại lệ',
        message: msg,
      });
    } finally {
      setSaving(false);
    }
  };

  const isUnsafeSchedule = liveAnalysis ? requiresScheduleAdjustment(liveAnalysis) : false;

  return (
    <Modal visible={visible} animationType="slide" transparent={false} onRequestClose={onClose}>
      <YStack flex={1} backgroundColor={THEME.colors.background}>
        {/* MODAL HEADER */}
        <XStack
          paddingHorizontal="$4"
          paddingTop={Platform.OS === 'ios' ? 50 : 20}
          paddingBottom="$3"
          backgroundColor={THEME.colors.card}
          borderBottomWidth={1}
          borderBottomColor={THEME.colors.borderLight}
          alignItems="center"
          justifyContent="space-between"
        >
          <Button
            backgroundColor="transparent"
            borderWidth={0}
            paddingHorizontal="$2"
            onPress={onClose}
            disabled={saving}
          >
            <Text fontSize={15} color={THEME.colors.textMuted}>
              Hủy
            </Text>
          </Button>

          <Text fontSize={17} fontWeight="800" color={THEME.colors.textMain}>
            Chỉnh sửa thông tin
          </Text>

          <Button
            backgroundColor={THEME.colors.primary}
            borderRadius={THEME.radius.md}
            paddingHorizontal="$3.5"
            paddingVertical="$2"
            onPress={handleSave}
            disabled={saving}
          >
            {saving ? (
              <Spinner size="small" color="#FFFFFF" />
            ) : (
              <Text fontSize={14} fontWeight="700" color="#FFFFFF">
                Lưu
              </Text>
            )}
          </Button>
        </XStack>

        <ScrollView ref={scrollViewRef} contentContainerStyle={{ padding: 16, paddingBottom: 60 }}>
          <YStack gap="$4">
            {/* THÔNG BÁO LỖI NẾU CÓ */}
            {validationError ? (
              <View
                backgroundColor="#FEE2E2"
                borderColor="#F87171"
                borderWidth={1}
                padding="$3"
                borderRadius={THEME.radius.md}
              >
                <Text fontSize={13} color={THEME.colors.danger} fontWeight="600">
                  ⚠️ {validationError}
                </Text>
              </View>
            ) : null}

            {/* 1. THÔNG TIN CÁ NHÂN CƠ BẢN */}
            <YStack
              backgroundColor={THEME.colors.card}
              padding="$4"
              borderRadius={THEME.radius.lg}
              borderWidth={1}
              borderColor={THEME.colors.borderLight}
              gap="$3"
            >
              <Text fontSize={15} fontWeight="700" color={THEME.colors.textMain}>
                Thông tin cá nhân
              </Text>

              {/* Ảnh đại diện */}
              {onPressChangeAvatar ? (
                <XStack
                  alignItems="center"
                  justifyContent="space-between"
                  backgroundColor={THEME.colors.background}
                  padding="$3"
                  borderRadius={THEME.radius.md}
                  borderWidth={1}
                  borderColor={THEME.colors.borderLight}
                >
                  <XStack alignItems="center" gap="$3" flex={1}>
                    <View
                      width={52}
                      height={52}
                      borderRadius={26}
                      overflow="hidden"
                      backgroundColor="#FEEAD2"
                      alignItems="center"
                      justifyContent="center"
                    >
                      {profile?.avatar_url && !avatarPreviewError ? (
                        <Image
                          source={{ uri: profile.avatar_url }}
                          style={{ width: 52, height: 52, borderRadius: 26 }}
                          resizeMode="cover"
                          onError={() => setAvatarPreviewError(true)}
                        />
                      ) : (
                        <Text fontSize={24}>🧑</Text>
                      )}
                    </View>
                    <YStack flex={1} gap="$0.5">
                      <Text fontSize={14} fontWeight="700" color={THEME.colors.textMain}>
                        Ảnh đại diện
                      </Text>
                      <Text fontSize={12} color={THEME.colors.textMuted}>
                        JPG, PNG hoặc WebP (tối đa 5MB)
                      </Text>
                    </YStack>
                  </XStack>

                  <Button
                    backgroundColor="#E8EEFF"
                    borderRadius={THEME.radius.md}
                    paddingHorizontal="$3"
                    height={36}
                    disabled={isUploadingAvatar}
                    onPress={onPressChangeAvatar}
                  >
                    {isUploadingAvatar ? (
                      <Spinner size="small" color={THEME.colors.primary} />
                    ) : (
                      <Text fontSize={12} fontWeight="700" color={THEME.colors.primaryDark}>
                        Đổi ảnh
                      </Text>
                    )}
                  </Button>
                </XStack>
              ) : null}

              {/* Họ và tên */}
              <YStack gap="$1.5">
                <Text fontSize={13} fontWeight="600" color={THEME.colors.textMuted}>
                  Họ và tên
                </Text>
                <Input
                  value={fullName}
                  onChangeText={setFullName}
                  placeholder="Nhập họ và tên"
                  backgroundColor={THEME.colors.background}
                  borderRadius={THEME.radius.md}
                  borderColor={THEME.colors.border}
                  height={44}
                  paddingHorizontal="$3"
                />
              </YStack>

              {/* Giới tính sinh học */}
              <YStack gap="$1.5">
                <Text fontSize={13} fontWeight="600" color={THEME.colors.textMuted}>
                  Giới tính sinh học
                </Text>
                <XStack gap="$3">
                  <Button
                    flex={1}
                    height={42}
                    backgroundColor={gender === 'Nam' ? THEME.colors.primary : THEME.colors.background}
                    borderColor={gender === 'Nam' ? THEME.colors.primary : THEME.colors.border}
                    borderWidth={1}
                    borderRadius={THEME.radius.md}
                    onPress={() => setGender('Nam')}
                  >
                    <Text
                      fontSize={14}
                      fontWeight="700"
                      color={gender === 'Nam' ? '#FFFFFF' : THEME.colors.textMain}
                    >
                      ♂ Nam giới
                    </Text>
                  </Button>

                  <Button
                    flex={1}
                    height={42}
                    backgroundColor={gender === 'Nữ' ? THEME.colors.primary : THEME.colors.background}
                    borderColor={gender === 'Nữ' ? THEME.colors.primary : THEME.colors.border}
                    borderWidth={1}
                    borderRadius={THEME.radius.md}
                    onPress={() => setGender('Nữ')}
                  >
                    <Text
                      fontSize={14}
                      fontWeight="700"
                      color={gender === 'Nữ' ? '#FFFFFF' : THEME.colors.textMain}
                    >
                      ♀ Nữ giới
                    </Text>
                  </Button>
                </XStack>
              </YStack>

              {/* Tuổi & Chiều cao */}
              <XStack gap="$3">
                <YStack flex={1} gap="$1.5">
                  <Text fontSize={13} fontWeight="600" color={THEME.colors.textMuted}>
                    Độ tuổi (13-100)
                  </Text>
                  <Input
                    value={age}
                    onChangeText={setAge}
                    keyboardType="numeric"
                    placeholder="25"
                    backgroundColor={THEME.colors.background}
                    borderRadius={THEME.radius.md}
                    borderColor={THEME.colors.border}
                    height={44}
                    paddingHorizontal="$3"
                  />
                </YStack>

                <YStack flex={1} gap="$1.5">
                  <Text fontSize={13} fontWeight="600" color={THEME.colors.textMuted}>
                    Chiều cao (100-250 cm)
                  </Text>
                  <Input
                    value={height}
                    onChangeText={setHeight}
                    keyboardType="numeric"
                    placeholder="170"
                    backgroundColor={THEME.colors.background}
                    borderRadius={THEME.radius.md}
                    borderColor={THEME.colors.border}
                    height={44}
                    paddingHorizontal="$3"
                  />
                </YStack>
              </XStack>

              {/* Cân nặng hiện tại & Mục tiêu */}
              <XStack gap="$3">
                <YStack flex={1} gap="$1.5">
                  <Text fontSize={13} fontWeight="600" color={THEME.colors.textMuted}>
                    Cân nặng hiện tại (kg)
                  </Text>
                  <Input
                    value={currentWeight}
                    onChangeText={setCurrentWeight}
                    keyboardType="decimal-pad"
                    placeholder="65"
                    backgroundColor={THEME.colors.background}
                    borderRadius={THEME.radius.md}
                    borderColor={THEME.colors.border}
                    height={44}
                    paddingHorizontal="$3"
                  />
                </YStack>

                <YStack flex={1} gap="$1.5">
                  <Text fontSize={13} fontWeight="600" color={THEME.colors.textMuted}>
                    Cân nặng mục tiêu (kg)
                  </Text>
                  <Input
                    value={targetWeight}
                    onChangeText={setTargetWeight}
                    keyboardType="decimal-pad"
                    placeholder="60"
                    backgroundColor={THEME.colors.background}
                    borderRadius={THEME.radius.md}
                    borderColor={THEME.colors.border}
                    height={44}
                    paddingHorizontal="$3"
                  />
                </YStack>
              </XStack>
            </YStack>

            {/* 2. MỨC ĐỘ VẬN ĐỘNG (PAL) */}
            <YStack
              onLayout={(e) => {
                goalSectionY.current = e.nativeEvent.layout.y;
              }}
              backgroundColor={THEME.colors.card}
              padding="$4"
              borderRadius={THEME.radius.lg}
              borderWidth={1}
              borderColor={THEME.colors.borderLight}
              gap="$3"
            >
              <Text fontSize={15} fontWeight="700" color={THEME.colors.textMain}>
                Mức độ vận động (PAL)
              </Text>

              <YStack gap="$2">
                {ACTIVITY_LEVELS.map((item) => {
                  const isSelected =
                    activityLevel.toLowerCase() === item.label.toLowerCase() ||
                    activityLevel.toLowerCase() === item.key.toLowerCase();

                  return (
                    <XStack
                      key={item.key}
                      padding="$3"
                      borderRadius={THEME.radius.md}
                      backgroundColor={isSelected ? '#E8EEFF' : THEME.colors.background}
                      borderWidth={1}
                      borderColor={isSelected ? THEME.colors.primary : THEME.colors.border}
                      alignItems="center"
                      justifyContent="space-between"
                      onPress={() => setActivityLevel(item.label)}
                      cursor="pointer"
                    >
                      <YStack gap="$0.5" flex={1}>
                        <Text
                          fontSize={14}
                          fontWeight="700"
                          color={isSelected ? THEME.colors.primaryDark : THEME.colors.textMain}
                        >
                          {item.label}
                        </Text>
                        <Text fontSize={12} color={THEME.colors.textMuted}>
                          {item.sublabel}
                        </Text>
                      </YStack>

                      <View
                        width={20}
                        height={20}
                        borderRadius={10}
                        borderWidth={2}
                        borderColor={isSelected ? THEME.colors.primary : THEME.colors.border}
                        alignItems="center"
                        justifyContent="center"
                      >
                        {isSelected ? (
                          <View
                            width={10}
                            height={10}
                            borderRadius={5}
                            backgroundColor={THEME.colors.primary}
                          />
                        ) : null}
                      </View>
                    </XStack>
                  );
                })}
              </YStack>
            </YStack>

            {/* 3. MỤC TIÊU & THỜI GIAN */}
            <YStack
              backgroundColor={THEME.colors.card}
              padding="$4"
              borderRadius={THEME.radius.lg}
              borderWidth={1}
              borderColor={THEME.colors.borderLight}
              gap="$3"
            >
              <Text fontSize={15} fontWeight="700" color={THEME.colors.textMain}>
                Mục tiêu thể trạng
              </Text>

              {/* Loại mục tiêu */}
              <XStack gap="$2">
                {['Giảm cân', 'Giữ cân', 'Tăng cân'].map((type) => {
                  const isSelected = goalType.toLowerCase().includes(type.toLowerCase());
                  return (
                    <Button
                      key={type}
                      flex={1}
                      height={40}
                      backgroundColor={isSelected ? THEME.colors.primary : THEME.colors.background}
                      borderColor={isSelected ? THEME.colors.primary : THEME.colors.border}
                      borderWidth={1}
                      borderRadius={THEME.radius.md}
                      onPress={() => handleSelectGoalType(type)}
                    >
                      <Text
                        fontSize={13}
                        fontWeight="700"
                        color={isSelected ? '#FFFFFF' : THEME.colors.textMain}
                      >
                        {type}
                      </Text>
                    </Button>
                  );
                })}
              </XStack>

              {/* Số ngày mục tiêu */}
              <YStack gap="$1.5">
                <Text fontSize={13} fontWeight="600" color={THEME.colors.textMuted}>
                  Thời gian đạt mục tiêu (7-730 ngày)
                </Text>
                <Input
                  value={targetDays}
                  onChangeText={setTargetDays}
                  keyboardType="numeric"
                  placeholder="60"
                  backgroundColor={THEME.colors.background}
                  borderRadius={THEME.radius.md}
                  borderColor={THEME.colors.border}
                  height={44}
                  paddingHorizontal="$3"
                />
              </YStack>
            </YStack>

            {/* 4. TÍNH TOÁN DINH DƯỠNG THỜI GIAN THỰC (ĐỒNG BỘ GOAL AI SERVICE) */}
            <YStack
              backgroundColor={isUnsafeSchedule ? '#FEF3C7' : '#EFF6FF'}
              padding="$4"
              borderRadius={THEME.radius.lg}
              borderWidth={1}
              borderColor={isUnsafeSchedule ? '#F59E0B' : '#BFDBFE'}
              gap="$3"
            >
              <XStack justifyContent="space-between" alignItems="center" gap="$2">
                <Text fontSize={14} fontWeight="800" color={THEME.colors.primaryDark} flex={1}>
                  Tính toán Dinh dưỡng (Mifflin-St Jeor)
                </Text>
                {liveAnalysis ? (
                  <View
                    backgroundColor="#DBEAFE"
                    paddingHorizontal="$2"
                    paddingVertical="$1"
                    borderRadius={THEME.radius.sm}
                  >
                    <Text fontSize={11} fontWeight="700" color={THEME.colors.primaryDark}>
                      BMI: {liveAnalysis.currentBMI}
                    </Text>
                  </View>
                ) : null}
              </XStack>

              {liveAnalysis ? (
                <>
                  <XStack gap="$2">
                    <YStack
                      flex={1}
                      backgroundColor="#FFFFFF"
                      padding="$2.5"
                      borderRadius={THEME.radius.md}
                      alignItems="center"
                    >
                      <Text fontSize={11} color={THEME.colors.textMuted}>
                        BMR cơ sở
                      </Text>
                      <Text fontSize={17} fontWeight="800" color={THEME.colors.textMain}>
                        {liveAnalysis.bmr}
                      </Text>
                      <Text fontSize={10} color={THEME.colors.textLight}>
                        kcal/ngày
                      </Text>
                    </YStack>

                    <YStack
                      flex={1}
                      backgroundColor="#FFFFFF"
                      padding="$2.5"
                      borderRadius={THEME.radius.md}
                      alignItems="center"
                    >
                      <Text fontSize={11} color={THEME.colors.textMuted}>
                        TDEE tiêu thụ
                      </Text>
                      <Text fontSize={17} fontWeight="800" color={THEME.colors.calories}>
                        {liveAnalysis.tdee}
                      </Text>
                      <Text fontSize={10} color={THEME.colors.textLight}>
                        kcal/ngày
                      </Text>
                    </YStack>

                    <YStack
                      flex={1}
                      backgroundColor="#FFFFFF"
                      padding="$2.5"
                      borderRadius={THEME.radius.md}
                      alignItems="center"
                    >
                      <Text fontSize={11} color={THEME.colors.textMuted}>
                        Calo mục tiêu
                      </Text>
                      <Text fontSize={17} fontWeight="800" color={THEME.colors.primary}>
                        {liveAnalysis.dailyCalorieTarget}
                      </Text>
                      <Text fontSize={10} color={THEME.colors.textLight}>
                        kcal/ngày
                      </Text>
                    </YStack>
                  </XStack>

                  <Text
                    fontSize={12}
                    fontWeight="600"
                    color={isUnsafeSchedule ? '#B45309' : THEME.colors.textMuted}
                  >
                    {isUnsafeSchedule
                      ? liveAnalysis.suggestedTargetDaysMin
                        ? `⚠️ Tốc độ ~${liveAnalysis.ratePerWeek} kg/tuần vượt ngưỡng an toàn. Đề xuất tối thiểu ${liveAnalysis.suggestedTargetDaysMin} ngày.`
                        : `⚠️ Tốc độ ~${liveAnalysis.ratePerWeek} kg/tuần vượt ngưỡng an toàn. Hãy kéo dài thời hạn.`
                      : `✓ ${liveAnalysis.difficultyTitle} (${liveAnalysis.goalType}${liveAnalysis.ratePerWeek > 0 ? ` ~${liveAnalysis.ratePerWeek} kg/tuần` : ''})`}
                  </Text>
                </>
              ) : (
                <Text fontSize={12} color={THEME.colors.textMuted}>
                  Nhập đầy đủ tuổi (13-100), chiều cao (100-250cm), cân nặng (20-300kg) và thời hạn (7-730 ngày) để xem tính toán.
                </Text>
              )}
            </YStack>

            {/* NÚT LƯU THAY ĐỔI */}
            <Button
              backgroundColor={THEME.colors.primary}
              borderRadius={THEME.radius.md}
              height={48}
              onPress={handleSave}
              disabled={saving}
              marginTop="$2"
            >
              {saving ? (
                <Spinner size="small" color="#FFFFFF" />
              ) : (
                <Text fontSize={15} fontWeight="700" color="#FFFFFF">
                  💾 Lưu & Cập nhật chỉ số dinh dưỡng
                </Text>
              )}
            </Button>
          </YStack>
        </ScrollView>
      </YStack>
    </Modal>
  );
};

export default EditProfileModal;
