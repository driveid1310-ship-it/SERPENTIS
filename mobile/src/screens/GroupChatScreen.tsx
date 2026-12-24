import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import Header from '../components/Header/Header';
import AppButton from '../components/Button/AppButton';
import IconButton from '../components/Button/IconButton';
import AppIcon from '../components/Icon/AppIcon';
import EmptyState from '../components/Feedback/EmptyState';
import { useTheme } from '../context/ThemeContext';
import type { ThemeTokens } from '../theme/themes';
import { getGroupMessagesRequest, type GroupMessage } from '../api/groups';
import { initSocket, getSocket } from '../services/socket';
import { useAuth } from '../hooks/useAuth';

type Props = NativeStackScreenProps<RootStackParamList, 'GroupChat'>;

export default function GroupChatScreen({ navigation, route }: Props) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { groupId, groupName } = route.params;
  const { user } = useAuth();

  const [messages, setMessages] = useState<GroupMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [text, setText] = useState('');
  const [socketConnected, setSocketConnected] = useState(false);
  const [socketNotice, setSocketNotice] = useState<string | null>(null);
  const flatListRef = useRef<FlatList>(null);

  useEffect(() => {
    let isActive = true;
    let onNewMessage: ((msg: GroupMessage) => void) | null = null;
    let onConnect: (() => void) | null = null;
    let onDisconnect: (() => void) | null = null;
    let onConnectError: (() => void) | null = null;

    const setup = async () => {
      try {
        const hist = await getGroupMessagesRequest(groupId, 1);
        if (isActive) {
          setMessages(hist);
          setPage(1);
          setHasMoreMessages(hist.length >= 50);
        }

        const socket = await initSocket();
        if (socket && isActive) {
          setSocketConnected(socket.connected);
          socket.emit('joinGroup', groupId);

          onConnect = () => {
            if (!isActive) return;
            setSocketConnected(true);
            setSocketNotice(null);
            socket.emit('joinGroup', groupId);
          };

          onDisconnect = () => {
            if (!isActive) return;
            setSocketConnected(false);
            setSocketNotice('Chat disconnected. Reconnecting automatically...');
          };

          onConnectError = () => {
            if (!isActive) return;
            setSocketConnected(false);
            setSocketNotice('Unable to reach live chat server. Retrying...');
          };

          onNewMessage = (msg: GroupMessage) => {
            setMessages((prev) =>
              prev.some((m) => m._id === msg._id) ? prev : [msg, ...prev],
            );
          };

          socket.on('connect', onConnect);
          socket.on('disconnect', onDisconnect);
          socket.on('connect_error', onConnectError);
          socket.on('newMessage', onNewMessage);
        }
      } catch (err) {
        console.error('Chat setup failed', err);
        if (isActive) {
          setSocketNotice('Failed to load group chat history.');
        }
      } finally {
        if (isActive) setLoading(false);
      }
    };

    setup();

    return () => {
      isActive = false;
      const socket = getSocket();
      if (socket) {
        socket.emit('leaveGroup', groupId);
        if (onConnect) socket.off('connect', onConnect);
        if (onDisconnect) socket.off('disconnect', onDisconnect);
        if (onConnectError) socket.off('connect_error', onConnectError);
        if (onNewMessage) socket.off('newMessage', onNewMessage);
      }
    };
  }, [groupId]);

  const handleLoadOlder = useCallback(async () => {
    if (loadingMore || !hasMoreMessages) return;
    setLoadingMore(true);
    try {
      const nextPage = page + 1;
      const older = await getGroupMessagesRequest(groupId, nextPage);
      setMessages((prev) => {
        const seen = new Set(prev.map((m) => m._id));
        const uniqueOlder = older.filter((m) => !seen.has(m._id));
        return [...prev, ...uniqueOlder];
      });
      setPage(nextPage);
      setHasMoreMessages(older.length >= 50);
    } catch {
      setSocketNotice('Unable to load older messages right now.');
    } finally {
      setLoadingMore(false);
    }
  }, [groupId, hasMoreMessages, loadingMore, page]);

  const handleSend = () => {
    if (!text.trim()) return;
    const socket = getSocket();
    if (!socket || !socket.connected) {
      setSocketNotice('Cannot send message while disconnected. Waiting to reconnect...');
      return;
    }
    socket.emit('sendMessage', { groupId, text: text.trim() }, (res: { error?: string }) => {
      if (res && res.error) {
        setSocketNotice(String(res.error));
      }
    });
    setText('');
  };

  const renderMessage = useCallback(
    ({ item }: { item: GroupMessage }) => {
      const isMe = item.sender._id === user?.id;
      const reportRef = item.sharedReport;
      const reportId =
        typeof reportRef === 'string'
          ? reportRef
          : reportRef && typeof reportRef === 'object'
            ? (reportRef as { _id?: string })._id
            : null;
      const reportTitle =
        typeof reportRef === 'object' &&
        reportRef !== null &&
        (reportRef as { title?: string }).title
          ? (reportRef as { title: string }).title
          : 'Shared Report';
      const reportMeta =
        typeof reportRef === 'object' &&
        reportRef !== null &&
        (reportRef as { category?: string; status?: string }).category
          ? `${(reportRef as { category: string }).category} • ${(reportRef as { status?: string }).status || ''}`
          : null;

      return (
        <View
          style={[
            styles.messageWrapper,
            isMe ? styles.myMessageWrapper : styles.theirMessageWrapper,
          ]}
        >
          {!isMe ? (
            <Text style={styles.senderName}>{item.sender.fullName}</Text>
          ) : null}
          <View style={[styles.bubble, isMe ? styles.myBubble : styles.theirBubble]}>
            <Text
              style={[
                styles.messageText,
                isMe ? styles.myMessageText : styles.theirMessageText,
              ]}
            >
              {item.text}
            </Text>
            {reportId ? (
              <Pressable
                style={[
                  styles.sharedReportCard,
                  isMe && styles.sharedReportCardMine,
                ]}
                onPress={() => navigation.navigate('ReportDetails', { reportId })}
              >
                <View style={styles.sharedTitleRow}>
                  <AppIcon
                    name="file-text"
                    size="xs"
                    color={isMe ? theme.colors.onPrimary : theme.colors.primary}
                  />
                  <Text
                    style={[
                      styles.sharedReportTitle,
                      isMe && styles.myMessageText,
                    ]}
                  >
                    {reportTitle}
                  </Text>
                </View>
                {reportMeta ? (
                  <Text
                    style={[
                      styles.sharedReportMeta,
                      isMe && styles.sharedReportMetaMine,
                    ]}
                  >
                    {reportMeta}
                  </Text>
                ) : null}
                <Text
                  style={[
                    styles.sharedReportTap,
                    isMe && styles.myMessageText,
                  ]}
                >
                  Tap to view report
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      );
    },
    [user, navigation, styles, theme.colors.onPrimary, theme.colors.primary],
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Header
          title={groupName}
          subtitle={socketConnected ? 'Live chat connected' : 'Connecting...'}
          onBackPress={() => navigation.goBack()}
        />

        {socketNotice ? (
          <View style={styles.connectionBanner}>
            <AppIcon name="alert-circle" size="xs" color={theme.colors.warning} />
            <Text style={styles.connectionBannerText}>{socketNotice}</Text>
          </View>
        ) : null}

        {loading ? (
          <View style={styles.loaderWrap}>
            <ActivityIndicator size="large" color={theme.colors.primary} />
          </View>
        ) : (
          <FlatList
            ref={flatListRef}
            data={messages}
            keyExtractor={(item) => item._id}
            renderItem={renderMessage}
            inverted
            contentContainerStyle={styles.listContent}
            ListFooterComponent={
              hasMoreMessages ? (
                <View style={styles.loadOlderWrap}>
                  <AppButton
                    label="Load Older Messages"
                    loadingLabel="Loading..."
                    variant="outline"
                    size="sm"
                    fullWidth={false}
                    loading={loadingMore}
                    disabled={loadingMore}
                    onPress={handleLoadOlder}
                  />
                </View>
              ) : null
            }
            ListEmptyComponent={
              <EmptyState
                icon="message-square"
                title="No messages yet"
                description="Start the conversation with your neighborhood group."
              />
            }
          />
        )}

        <View style={styles.inputContainer}>
          <TextInput
            style={styles.input}
            value={text}
            onChangeText={setText}
            placeholder="Message group..."
            placeholderTextColor={theme.colors.placeholder}
            multiline
            maxLength={1000}
          />
          <IconButton
            icon="send"
            onPress={handleSend}
            variant="primary"
            size="md"
            disabled={!text.trim()}
            accessibilityLabel="Send Message"
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    container: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    loaderWrap: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    listContent: {
      padding: theme.spacing.md,
      gap: theme.spacing.sm,
      flexGrow: 1,
    },
    messageWrapper: {
      maxWidth: '82%',
      marginVertical: 3,
    },
    myMessageWrapper: {
      alignSelf: 'flex-end',
    },
    theirMessageWrapper: {
      alignSelf: 'flex-start',
    },
    senderName: {
      fontSize: 11,
      fontWeight: theme.typography.fontWeights.semibold,
      color: theme.colors.textSecondary,
      marginBottom: 3,
      marginLeft: 6,
    },
    bubble: {
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderRadius: theme.radius.lg,
    },
    myBubble: {
      backgroundColor: theme.colors.primary,
      borderBottomRightRadius: 4,
    },
    theirBubble: {
      backgroundColor: theme.colors.surface,
      borderBottomLeftRadius: 4,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    messageText: {
      fontSize: theme.typography.fontSizes.md,
      lineHeight: 20,
    },
    myMessageText: {
      color: theme.colors.onPrimary,
    },
    theirMessageText: {
      color: theme.colors.text,
    },
    inputContainer: {
      flexDirection: 'row',
      padding: theme.spacing.sm,
      paddingHorizontal: theme.spacing.md,
      backgroundColor: theme.colors.surface,
      borderTopWidth: 1,
      borderColor: theme.colors.border,
      alignItems: 'flex-end',
      gap: theme.spacing.sm,
    },
    input: {
      flex: 1,
      backgroundColor: theme.colors.surfaceMuted,
      borderWidth: 1,
      borderColor: theme.colors.border,
      borderRadius: theme.radius.xl,
      paddingHorizontal: theme.spacing.md,
      paddingVertical: Platform.OS === 'ios' ? 11 : 9,
      color: theme.colors.text,
      minHeight: 44,
      maxHeight: 120,
      fontSize: theme.typography.fontSizes.md,
    },
    sharedReportCard: {
      marginTop: theme.spacing.sm,
      padding: theme.spacing.sm,
      backgroundColor: theme.colors.surfaceMuted,
      borderRadius: theme.radius.sm,
      borderLeftWidth: 3,
      borderLeftColor: theme.colors.primary,
    },
    sharedReportCardMine: {
      backgroundColor: 'rgba(0,0,0,0.14)',
      borderLeftColor: theme.colors.onPrimary,
    },
    sharedTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    sharedReportTitle: {
      fontSize: theme.typography.fontSizes.xs,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
      flex: 1,
    },
    sharedReportMeta: {
      fontSize: 11,
      color: theme.colors.textSecondary,
      textTransform: 'capitalize',
      marginTop: 2,
    },
    sharedReportMetaMine: {
      color: theme.colors.onPrimary,
      opacity: 0.85,
    },
    sharedReportTap: {
      fontSize: 11,
      color: theme.colors.primary,
      marginTop: 4,
      fontWeight: theme.typography.fontWeights.semibold,
    },
    connectionBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: theme.colors.warningSoft,
      borderBottomWidth: 1,
      borderColor: theme.colors.warning + '44',
      paddingHorizontal: theme.spacing.md,
      paddingVertical: 8,
    },
    connectionBannerText: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.warning,
      flex: 1,
    },
    loadOlderWrap: {
      alignItems: 'center',
      paddingVertical: theme.spacing.sm,
    },
  });
