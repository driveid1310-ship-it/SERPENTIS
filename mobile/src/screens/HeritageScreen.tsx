import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import Screen from '../components/Screen/Screen';
import Header from '../components/Header/Header';
import AppCard from '../components/Card/AppCard';
import AppButton from '../components/Button/AppButton';
import { ButtonGroup } from '../components/Button/ButtonGroup';
import ChoiceChip from '../components/Button/ChoiceChip';
import AppInput from '../components/Input/AppInput';
import AppIcon from '../components/Icon/AppIcon';
import { SkeletonList } from '../components/Feedback/SkeletonLoader';
import EmptyState from '../components/Feedback/EmptyState';
import ErrorState from '../components/Feedback/ErrorState';
import { SectionHeader, StatusBadge } from '../components/Status/StatusIndicator';
import { useTheme } from '../context/ThemeContext';
import type { ThemeTokens } from '../theme/themes';
import { useHeritage } from '../hooks/useHeritage';
import { PLACE_CATEGORY_OPTIONS, type PlaceCategory } from '../types/place';
import {
  fetchMyPlaceReviewIds,
  HeritageServiceError,
  submitPlaceReview,
} from '../services/heritageService';

type HeritageScreenNavigationProp = NativeStackNavigationProp<
  RootStackParamList,
  'Heritage'
>;

interface HeritageScreenProps {
  navigation: HeritageScreenNavigationProp;
}

const CATEGORY_LABEL_BY_KEY: Record<PlaceCategory, string> =
  PLACE_CATEGORY_OPTIONS.reduce(
    (accumulator, option) => {
      accumulator[option.key] = option.label;
      return accumulator;
    },
    {} as Record<PlaceCategory, string>,
  );

export default function HeritageScreen({ navigation }: HeritageScreenProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [selectedCategory, setSelectedCategory] =
    useState<PlaceCategory | null>(null);
  const [searchText, setSearchText] = useState('');
  const [activeSearch, setActiveSearch] = useState('');
  const [reviewedPlaceIds, setReviewedPlaceIds] = useState<Set<string>>(
    new Set(),
  );
  const [reviewLookupError, setReviewLookupError] = useState<string | null>(
    null,
  );
  const [reviewingPlaceId, setReviewingPlaceId] = useState<string | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const reviewSubmissionInProgress = useRef(false);

  const { status, places, errorMessage, refetch, favoritedPlaceIds, toggleFavorite } =
    useHeritage(selectedCategory, activeSearch);

  useEffect(() => {
    let isActive = true;

    fetchMyPlaceReviewIds()
      .then((ids) => {
        if (isActive) {
          setReviewedPlaceIds(new Set(ids));
          setReviewLookupError(null);
        }
      })
      .catch((error: unknown) => {
        if (isActive) {
          setReviewLookupError(
            error instanceof HeritageServiceError
              ? error.message
              : 'Unable to check your existing place reviews.',
          );
        }
      });

    return () => {
      isActive = false;
    };
  }, []);

  const handleBackPress = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleCategoryPress = useCallback((key: PlaceCategory) => {
    setSelectedCategory((previous) => (previous === key ? null : key));
  }, []);

  const handleStartReview = useCallback((placeId: string) => {
    setReviewingPlaceId(placeId);
    setReviewRating(5);
    setReviewComment('');
    setReviewError(null);
  }, []);

  const handleSubmitReview = useCallback(async () => {
    if (!reviewingPlaceId || reviewSubmissionInProgress.current) {
      return;
    }

    reviewSubmissionInProgress.current = true;
    setIsSubmittingReview(true);
    setReviewError(null);

    try {
      await submitPlaceReview(
        reviewingPlaceId,
        reviewRating,
        reviewComment.trim(),
      );
      setReviewedPlaceIds((previous) => new Set(previous).add(reviewingPlaceId));
      setReviewingPlaceId(null);
      setReviewComment('');
      refetch();
    } catch (error) {
      setReviewError(
        error instanceof HeritageServiceError
          ? error.message
          : 'Unable to submit your review. Please try again.',
      );
    } finally {
      reviewSubmissionInProgress.current = false;
      setIsSubmittingReview(false);
    }
  }, [refetch, reviewComment, reviewRating, reviewingPlaceId]);

  const handleCancelReview = useCallback(() => {
    setReviewingPlaceId(null);
    setReviewError(null);
  }, []);

  return (
    <Screen scrollable keyboardAvoiding={false}>
      <Header
        title="City Heritage"
        subtitle="Historical landmarks & cultural sites"
        onBackPress={handleBackPress}
      />

      <View style={styles.contentWrap}>
        <AppCard elevation="sm" style={styles.searchCard}>
          <AppInput
            placeholder="Search landmarks, forts, parks..."
            value={searchText}
            onChangeText={(val) => {
              setSearchText(val);
              if (!val.trim()) setActiveSearch('');
            }}
            onSubmitEditing={() => setActiveSearch(searchText.trim())}
            returnKeyType="search"
            leftIcon={<AppIcon name="search" size="sm" color={theme.colors.textSecondary} />}
          />
          <ButtonGroup>
            <AppButton
              label="Search Places"
              variant="primary"
              size="sm"
              fullWidth={false}
              onPress={() => setActiveSearch(searchText.trim())}
              disabled={!searchText.trim()}
            />
            {activeSearch ? (
              <AppButton
                label="Clear"
                variant="secondary"
                size="sm"
                fullWidth={false}
                onPress={() => {
                  setSearchText('');
                  setActiveSearch('');
                }}
              />
            ) : null}
          </ButtonGroup>
        </AppCard>

        <SectionHeader
          title="Filter by Category"
          actionLabel={selectedCategory ? 'Clear' : undefined}
          onActionPress={selectedCategory ? () => setSelectedCategory(null) : undefined}
        />

        <View style={styles.categoryGrid}>
          {PLACE_CATEGORY_OPTIONS.map((category) => (
            <View key={category.key} style={styles.categoryItem}>
              <ChoiceChip
                label={category.label}
                selected={selectedCategory === category.key}
                onPress={() => handleCategoryPress(category.key)}
                size="md"
                fullWidth
                style={styles.categoryChipRadius}
              />
            </View>
          ))}
        </View>

        <SectionHeader
          title={
            selectedCategory
              ? `${CATEGORY_LABEL_BY_KEY[selectedCategory]} Spots`
              : 'All Heritage Spots'
          }
          style={styles.resultsHeader}
        />

        {reviewLookupError ? (
          <Text style={styles.reviewNotice}>
            {reviewLookupError} The server will still prevent duplicate reviews.
          </Text>
        ) : null}

        {status === 'loading' ? <SkeletonList count={3} /> : null}

        {status === 'error' ? (
          <ErrorState
            title="Couldn't load heritage spots"
            message={errorMessage ?? 'Please try again.'}
            onRetry={refetch}
          />
        ) : null}

        {status === 'empty' ? (
          <EmptyState
            icon="landmark"
            title="No heritage spots found"
            description="No cultural landmarks matched the selected category."
          />
        ) : null}

        {status === 'success'
          ? places.map((place) => {
              const isFavorited = favoritedPlaceIds.has(place._id);
              return (
                <AppCard key={place._id} elevation="sm" style={styles.spotCard}>
                  <View style={styles.spotCardHeader}>
                    <View style={styles.spotTitleWrap}>
                      <Text style={styles.spotName} numberOfLines={2}>
                        {place.name}
                      </Text>
                      {place.address ? (
                        <Text style={styles.spotAddress}>{place.address}</Text>
                      ) : null}
                    </View>
                    <StatusBadge
                      label={CATEGORY_LABEL_BY_KEY[place.category]}
                      tone="primary"
                    />
                  </View>

                  <Text style={styles.spotDescription} numberOfLines={3}>
                    {place.description}
                  </Text>

                  <View style={styles.metaBar}>
                    <View style={styles.ratingSummaryRow}>
                      <AppIcon name="star" size="xs" color={theme.colors.warning} />
                      <Text style={styles.reviewSummary}>
                        {place.totalReviews > 0
                          ? `${place.averageRating.toFixed(1)} / 5 (${place.totalReviews} review${place.totalReviews === 1 ? '' : 's'})`
                          : 'No reviews yet'}
                      </Text>
                    </View>

                    <Pressable
                      hitSlop={6}
                      accessibilityRole="button"
                      accessibilityLabel={`${isFavorited ? 'Remove favorite' : 'Favorite'} ${place.name}`}
                      accessibilityState={{ selected: isFavorited }}
                      style={({ pressed }) => [
                        styles.favoriteButton,
                        isFavorited && styles.favoriteButtonActive,
                        pressed && styles.pressed,
                      ]}
                      onPress={async () => {
                        await toggleFavorite(place);
                      }}
                    >
                      <AppIcon
                        name="heart"
                        size="xs"
                        color={isFavorited ? theme.colors.error : theme.colors.textSecondary}
                      />
                      <Text
                        style={[
                          styles.favoriteText,
                          isFavorited && styles.favoriteTextActive,
                        ]}
                      >
                        {place.favorites}
                      </Text>
                    </Pressable>
                  </View>

                  {reviewedPlaceIds.has(place._id) ? (
                    <View style={styles.reviewedRow}>
                      <AppIcon name="check-circle" size="xs" color={theme.colors.success} />
                      <Text style={styles.reviewedLabel}>You reviewed this place</Text>
                    </View>
                  ) : reviewingPlaceId === place._id ? (
                    <View style={styles.reviewForm}>
                      <Text style={styles.reviewFormLabel}>Your Rating</Text>
                      <View style={styles.ratingRow}>
                        {[1, 2, 3, 4, 5].map((rating) => (
                          <Pressable
                            key={rating}
                            onPress={() => setReviewRating(rating)}
                            disabled={isSubmittingReview}
                            accessibilityRole="button"
                            accessibilityLabel={`${rating} star${rating === 1 ? '' : 's'}`}
                            accessibilityState={{ selected: reviewRating === rating }}
                            style={[
                              styles.ratingButton,
                              reviewRating === rating && styles.ratingButtonSelected,
                            ]}
                          >
                            <AppIcon
                              name="star"
                              size="sm"
                              color={
                                rating <= reviewRating
                                  ? theme.colors.warning
                                  : theme.colors.textTertiary
                              }
                            />
                            <Text
                              style={[
                                styles.ratingText,
                                reviewRating === rating && styles.ratingTextSelected,
                              ]}
                            >
                              {rating}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                      <AppInput
                        label="Comment (Optional)"
                        placeholder="Share historical context or visitor tips"
                        value={reviewComment}
                        onChangeText={setReviewComment}
                        multiline
                        maxLength={500}
                        editable={!isSubmittingReview}
                      />
                      {reviewError ? (
                        <Text style={styles.reviewError}>{reviewError}</Text>
                      ) : null}
                      <ButtonGroup style={styles.reviewActions}>
                        <AppButton
                          label="Cancel"
                          onPress={handleCancelReview}
                          variant="secondary"
                          size="md"
                          fullWidth={false}
                          disabled={isSubmittingReview}
                          style={styles.reviewActionButton}
                        />
                        <AppButton
                          label="Submit Review"
                          onPress={handleSubmitReview}
                          size="md"
                          fullWidth={false}
                          loading={isSubmittingReview}
                          loadingLabel="Saving..."
                          disabled={isSubmittingReview}
                          style={styles.reviewActionButton}
                        />
                      </ButtonGroup>
                    </View>
                  ) : (
                    <AppButton
                      label="Write a Review"
                      onPress={() => handleStartReview(place._id)}
                      variant="outline"
                      size="md"
                      style={styles.reviewStartButton}
                    />
                  )}
                </AppCard>
              );
            })
          : null}
      </View>
    </Screen>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    contentWrap: {
      padding: theme.spacing.md,
    },
    searchCard: {
      marginBottom: theme.spacing.md,
      padding: theme.spacing.md,
    },
    categoryGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      marginHorizontal: -theme.spacing.xs,
      marginBottom: theme.spacing.md,
    },
    categoryItem: {
      width: '50%',
      paddingHorizontal: theme.spacing.xs,
      marginBottom: theme.spacing.sm,
    },
    categoryChipRadius: {
      borderRadius: theme.radius.md,
    },
    pressed: {
      opacity: 0.78,
    },
    resultsHeader: {
      marginTop: theme.spacing.xs,
    },
    spotCard: {
      marginBottom: theme.spacing.md,
      padding: theme.spacing.md,
    },
    spotCardHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: theme.spacing.sm,
      marginBottom: theme.spacing.xs,
    },
    spotTitleWrap: {
      flex: 1,
    },
    spotName: {
      fontSize: theme.typography.fontSizes.md,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
    },
    spotAddress: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textTertiary,
      marginTop: 2,
    },
    spotDescription: {
      fontSize: theme.typography.fontSizes.sm,
      color: theme.colors.textSecondary,
      lineHeight: 20,
      marginTop: 4,
    },
    metaBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: theme.spacing.md,
      paddingTop: theme.spacing.sm,
      borderTopWidth: 1,
      borderTopColor: theme.colors.border,
    },
    ratingSummaryRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    reviewSummary: {
      color: theme.colors.textSecondary,
      fontSize: theme.typography.fontSizes.xs,
      fontWeight: theme.typography.fontWeights.medium,
    },
    favoriteButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      minHeight: 38,
      paddingVertical: 6,
      paddingHorizontal: 12,
      borderRadius: theme.radius.round,
      backgroundColor: theme.colors.surfaceMuted,
      borderWidth: 1,
      borderColor: theme.colors.borderStrong,
    },
    favoriteButtonActive: {
      borderColor: theme.colors.error + '55',
      backgroundColor: theme.colors.errorSoft,
    },
    favoriteText: {
      fontSize: theme.typography.fontSizes.xs,
      fontWeight: theme.typography.fontWeights.semibold,
      color: theme.colors.textSecondary,
    },
    favoriteTextActive: {
      color: theme.colors.error,
    },
    reviewNotice: {
      color: theme.colors.warning,
      fontSize: theme.typography.fontSizes.xs,
      marginBottom: theme.spacing.md,
    },
    reviewedRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginTop: theme.spacing.sm,
    },
    reviewedLabel: {
      color: theme.colors.success,
      fontSize: theme.typography.fontSizes.xs,
      fontWeight: theme.typography.fontWeights.semibold,
    },
    reviewStartButton: {
      marginTop: theme.spacing.md,
    },
    reviewForm: {
      marginTop: theme.spacing.md,
      paddingTop: theme.spacing.md,
      borderTopWidth: 1,
      borderTopColor: theme.colors.border,
    },
    reviewFormLabel: {
      color: theme.colors.textSecondary,
      fontSize: theme.typography.fontSizes.xs,
      fontWeight: theme.typography.fontWeights.semibold,
      marginBottom: theme.spacing.sm,
    },
    ratingRow: {
      flexDirection: 'row',
      gap: theme.spacing.xs,
      marginBottom: theme.spacing.md,
    },
    ratingButton: {
      flex: 1,
      minHeight: 42,
      borderWidth: 1,
      borderColor: theme.colors.border,
      borderRadius: theme.radius.md,
      backgroundColor: theme.colors.surfaceMuted,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
    },
    ratingButtonSelected: {
      borderColor: theme.colors.primary,
      backgroundColor: theme.colors.primarySoft,
    },
    ratingText: {
      color: theme.colors.textSecondary,
      fontSize: theme.typography.fontSizes.xs,
      fontWeight: theme.typography.fontWeights.semibold,
    },
    ratingTextSelected: {
      color: theme.colors.primary,
    },
    reviewError: {
      color: theme.colors.error,
      fontSize: theme.typography.fontSizes.xs,
      marginBottom: theme.spacing.sm,
    },
    reviewActions: {
      flexDirection: 'row',
      gap: theme.spacing.sm,
    },
    reviewActionButton: {
      flex: 1,
    },
  });
