import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  RefreshControl,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  Heart,
  MessageCircle,
  Share2,
  Send,
  Users,
  Sparkles,
  CheckCircle,
  TrendingUp,
} from 'lucide-react-native';
import { colors, spacing, fontSize, fontWeight, borderRadius } from '../theme';
import { useAuth } from '../data/authStore';

interface CommunityPostItem {
  id: string;
  caption: string;
  author: {
    name: string;
    village?: string;
  };
  likesCount: number;
  commentsCount: number;
  isLiked: boolean;
  createdAt: string;
}

export default function CommunityScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<'feed' | 'explore'>('feed');
  const [posts, setPosts] = useState<CommunityPostItem[]>([]);
  const [newPostCaption, setNewPostCaption] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isPosting, setIsPosting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Initial sample posts with realistic Marathi/Indian farmer community content
  const samplePosts: CommunityPostItem[] = [
    {
      id: 'post-1',
      caption: '🌾 यंदा सोयाबीन पिकावर खोडकिडीचा प्रादुर्भाव दिसत आहे. कोणी निंबोळी अर्क फवारणी केली आहे का? उत्तम परिणाम मिळाले का?',
      author: {
        name: 'रमेश पाटील (Ramesh Patil)',
        village: 'Khadakawadi, Pune',
      },
      likesCount: 24,
      commentsCount: 8,
      isLiked: false,
      createdAt: '२ तासांपूर्वी',
    },
    {
      id: 'post-2',
      caption: '💧 ठिबक सिंचन अनुदान (Drip Irrigation Subsidy) मंजूर झाले! शेतकरी बांधवांनी महाडीबीटी पोर्टलवर लगेच कागदपत्रे तपासा.',
      author: {
        name: 'सचिन कदम (Sachin Kadam)',
        village: 'Baramati',
      },
      likesCount: 52,
      commentsCount: 14,
      isLiked: true,
      createdAt: '५ तासांपूर्वी',
    },
    {
      id: 'post-3',
      caption: '🍅 टोमॅटोचे आजचे बाजारभाव नारायणगाव मार्केटमध्ये ₹400-₹550 प्रति क्रेट आहेत. येत्या आठवड्यात आवक वाढण्याची शक्यता.',
      author: {
        name: 'अमोल शिंदे (Amol Shinde)',
        village: 'Junnar',
      },
      likesCount: 41,
      commentsCount: 19,
      isLiked: false,
      createdAt: 'काल',
    },
  ];

  useEffect(() => {
    loadPosts();
  }, [activeTab]);

  const loadPosts = async () => {
    setIsLoading(true);
    try {
      // In development fallback to high-quality interactive posts
      setPosts(samplePosts);
    } finally {
      setIsLoading(false);
      setRefreshing(false);
    }
  };

  const handleLike = (postId: string) => {
    setPosts((prev) =>
      prev.map((p) => {
        if (p.id === postId) {
          const isLiked = !p.isLiked;
          return {
            ...p,
            isLiked,
            likesCount: isLiked ? p.likesCount + 1 : p.likesCount - 1,
          };
        }
        return p;
      })
    );
  };

  const handleCreatePost = () => {
    if (!newPostCaption.trim()) return;

    setIsPosting(true);
    const newPost: CommunityPostItem = {
      id: `post-${Date.now()}`,
      caption: newPostCaption.trim(),
      author: {
        name: user?.name || 'माझे शेत (You)',
        village: user?.village || 'Maharashtra',
      },
      likesCount: 0,
      commentsCount: 0,
      isLiked: false,
      createdAt: 'आत्ताच',
    };

    setPosts([newPost, ...posts]);
    setNewPostCaption('');
    setIsPosting(false);
  };

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={handleBack}>
          <ArrowLeft size={22} color={colors.primaryText} />
        </TouchableOpacity>
        <View style={styles.headerTitleContainer}>
          <View style={styles.badgeRow}>
            <Text style={styles.headerTitle}>शेतकरी मंच (Community)</Text>
            <View style={styles.liveBadge}>
              <Text style={styles.liveText}>LIVE</Text>
            </View>
          </View>
          <Text style={styles.headerSubtitle}>शेतकऱ्यांचे अनुभव व चर्चा</Text>
        </View>
        <View style={styles.headerRightPlaceholder} />
      </View>

      {/* Segment Tabs */}
      <View style={styles.tabBar}>
        <TouchableOpacity
          style={[styles.tabButton, activeTab === 'feed' && styles.tabButtonActive]}
          onPress={() => setActiveTab('feed')}
        >
          <Users size={16} color={activeTab === 'feed' ? colors.primaryGreen : colors.secondaryText} />
          <Text style={[styles.tabText, activeTab === 'feed' && styles.tabTextActive]}>
            चर्चा फीड (Feed)
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tabButton, activeTab === 'explore' && styles.tabButtonActive]}
          onPress={() => setActiveTab('explore')}
        >
          <TrendingUp size={16} color={activeTab === 'explore' ? colors.primaryGreen : colors.secondaryText} />
          <Text style={[styles.tabText, activeTab === 'explore' && styles.tabTextActive]}>
            ट्रेंडिंग (Trending)
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadPosts();
            }}
            colors={[colors.primaryGreen]}
          />
        }
      >
        {/* Create Post Box */}
        <View style={styles.createCard}>
          <View style={styles.createCardHeader}>
            <View style={styles.avatarCircle}>
              <Text style={styles.avatarText}>
                {(user?.name || 'S')[0].toUpperCase()}
              </Text>
            </View>
            <Text style={styles.createCardPrompt}>
              काही विचारा किंवा अनुभव शेअर करा...
            </Text>
          </View>

          <TextInput
            style={styles.inputArea}
            placeholder="उदा. पिकांची माहिती, खतांचे प्रमाण किंवा बाजारभाव..."
            placeholderTextColor={colors.mutedText}
            value={newPostCaption}
            onChangeText={setNewPostCaption}
            multiline
            numberOfLines={3}
          />

          <View style={styles.createCardFooter}>
            <View style={styles.tipsRow}>
              <Sparkles size={14} color={colors.primaryGreen} />
              <Text style={styles.tipsText}>१००% शेतकरी मार्गदर्शन</Text>
            </View>
            <TouchableOpacity
              style={[
                styles.publishButton,
                (!newPostCaption.trim() || isPosting) && styles.publishButtonDisabled,
              ]}
              onPress={handleCreatePost}
              disabled={!newPostCaption.trim() || isPosting}
            >
              {isPosting ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <>
                  <Text style={styles.publishText}>पोस्ट करा</Text>
                  <Send size={14} color="#fff" style={{ marginLeft: 4 }} />
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>

        {/* Posts List */}
        {isLoading ? (
          <View style={styles.loaderContainer}>
            <ActivityIndicator size="large" color={colors.primaryGreen} />
          </View>
        ) : (
          posts.map((item) => (
            <View key={item.id} style={styles.postCard}>
              {/* Author Row */}
              <View style={styles.authorRow}>
                <View style={styles.authorAvatar}>
                  <Text style={styles.authorAvatarText}>
                    {item.author.name[0]}
                  </Text>
                </View>
                <View style={styles.authorInfo}>
                  <View style={styles.nameWithBadge}>
                    <Text style={styles.authorName}>{item.author.name}</Text>
                    <CheckCircle size={14} color={colors.primaryGreen} style={{ marginLeft: 4 }} />
                  </View>
                  <Text style={styles.postTime}>
                    {item.author.village} • {item.createdAt}
                  </Text>
                </View>
              </View>

              {/* Caption */}
              <Text style={styles.captionText}>{item.caption}</Text>

              {/* Action Bar */}
              <View style={styles.actionBar}>
                <TouchableOpacity
                  style={styles.actionButton}
                  onPress={() => handleLike(item.id)}
                >
                  <Heart
                    size={18}
                    color={item.isLiked ? '#E53E3E' : colors.secondaryText}
                    fill={item.isLiked ? '#E53E3E' : 'none'}
                  />
                  <Text
                    style={[
                      styles.actionCount,
                      item.isLiked && { color: '#E53E3E', fontWeight: '700' },
                    ]}
                  >
                    {item.likesCount}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.actionButton}>
                  <MessageCircle size={18} color={colors.secondaryText} />
                  <Text style={styles.actionCount}>{item.commentsCount}</Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.actionButton}>
                  <Share2 size={18} color={colors.secondaryText} />
                  <Text style={styles.actionCount}>शेअर</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F8FAF7',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  backButton: {
    padding: spacing.xs,
  },
  headerTitleContainer: {
    alignItems: 'center',
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerTitle: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
    color: colors.primaryText,
  },
  liveBadge: {
    backgroundColor: '#DEF7EC',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
  },
  liveText: {
    fontSize: 10,
    fontWeight: fontWeight.bold,
    color: '#0E9F6E',
  },
  headerSubtitle: {
    fontSize: fontSize.xs,
    color: colors.secondaryText,
    marginTop: 2,
  },
  headerRightPlaceholder: {
    width: 24,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  tabButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
    gap: 6,
  },
  tabButtonActive: {
    borderBottomColor: colors.primaryGreen,
  },
  tabText: {
    fontSize: fontSize.sm,
    color: colors.secondaryText,
    fontWeight: fontWeight.medium,
  },
  tabTextActive: {
    color: colors.primaryGreen,
    fontWeight: fontWeight.bold,
  },
  scrollContent: {
    padding: spacing.md,
    paddingBottom: 40,
  },
  createCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  createCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  avatarCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.primaryGreen,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
  },
  avatarText: {
    color: '#FFFFFF',
    fontWeight: fontWeight.bold,
    fontSize: 14,
  },
  createCardPrompt: {
    fontSize: fontSize.sm,
    color: colors.secondaryText,
    fontWeight: fontWeight.medium,
  },
  inputArea: {
    backgroundColor: '#F7FAFC',
    borderRadius: borderRadius.md,
    padding: spacing.sm,
    fontSize: fontSize.sm,
    color: colors.primaryText,
    textAlignVertical: 'top',
    minHeight: 70,
    borderWidth: 1,
    borderColor: '#EDF2F7',
  },
  createCardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.sm,
  },
  tipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  tipsText: {
    fontSize: fontSize.xs,
    color: colors.primaryGreen,
    fontWeight: fontWeight.medium,
  },
  publishButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primaryGreen,
    paddingVertical: 7,
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.full,
  },
  publishButtonDisabled: {
    backgroundColor: '#A0AEC0',
  },
  publishText: {
    color: '#FFFFFF',
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
  },
  loaderContainer: {
    paddingVertical: spacing.xl,
    alignItems: 'center',
  },
  postCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 3,
    elevation: 1,
  },
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  authorAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#E6FFFA',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
    borderWidth: 1,
    borderColor: '#B2F5EA',
  },
  authorAvatarText: {
    color: '#234E52',
    fontWeight: fontWeight.bold,
    fontSize: 16,
  },
  authorInfo: {
    flex: 1,
  },
  nameWithBadge: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  authorName: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold,
    color: colors.primaryText,
  },
  postTime: {
    fontSize: 11,
    color: colors.mutedText,
    marginTop: 1,
  },
  captionText: {
    fontSize: fontSize.sm,
    color: colors.primaryText,
    lineHeight: 22,
    marginBottom: spacing.md,
  },
  actionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#F0F4F8',
    paddingTop: spacing.xs,
    justifyContent: 'space-around',
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 12,
    gap: 6,
  },
  actionCount: {
    fontSize: 12,
    color: colors.secondaryText,
    fontWeight: fontWeight.medium,
  },
});
