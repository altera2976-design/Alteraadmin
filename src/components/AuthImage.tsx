import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, ImageResizeMode, ImageStyle, StyleProp, Text, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';
import { API_URL, STORAGE_KEYS } from '../constants/config';

interface AuthImageProps {
  src?: string | null;
  style?: StyleProp<ImageStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  resizeMode?: ImageResizeMode;
  placeholderHeight?: number;
  placeholderText?: string;
}

export function resolveMobileImageUri(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes('images.unsplash.com')) return '';
  if (trimmed.startsWith('data:') || trimmed.startsWith('file:') || trimmed.startsWith('content:')) {
    return trimmed;
  }
  const host = API_URL.replace(/\/api\/?$/, '');
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    if (/http:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?/i.test(trimmed)) {
      const pathPart = trimmed.replace(/^http:\/\/[^\/]+/, '');
      return `${host}/${pathPart.replace(/^\/+/, '')}`;
    }
    return trimmed;
  }
  return `${host}/${trimmed.replace(/^\/+/, '')}`;
}

export default function AuthImage({
  src,
  style,
  containerStyle,
  resizeMode = 'cover',
  placeholderHeight = 80,
  placeholderText = 'No Image',
}: AuthImageProps) {
  const uri = resolveMobileImageUri(src);
  const needsAuth = uri.includes('/api/files/drive/');
  const [token, setToken] = useState<string | null>(null);
  const [tokenReady, setTokenReady] = useState(!needsAuth);
  const [loading, setLoading] = useState(Boolean(uri));
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    if (!uri) {
      setLoading(false);
      return;
    }
    setLoading(true);
    if (!needsAuth) {
      setTokenReady(true);
      return;
    }
    let mounted = true;
    SecureStore.getItemAsync(STORAGE_KEYS.TOKEN)
      .then((tok) => {
        if (mounted) {
          setToken(tok);
          setTokenReady(true);
        }
      })
      .catch(() => {
        if (mounted) setTokenReady(true);
      });
    return () => {
      mounted = false;
    };
  }, [uri, needsAuth]);

  if (!uri || failed) {
    return (
      <View
        style={[
          {
            height: placeholderHeight,
            width: '100%',
            backgroundColor: '#F1F5F9',
            justifyContent: 'center',
            alignItems: 'center',
            gap: 4,
          },
          containerStyle,
        ]}
      >
        <Ionicons name="image-outline" size={26} color="#94A3B8" />
        <Text style={{ fontSize: 11, color: '#64748B', fontWeight: '600' }}>
          {failed ? 'Image Unavailable' : placeholderText}
        </Text>
      </View>
    );
  }

  return (
    <View style={[{ position: 'relative', overflow: 'hidden', backgroundColor: '#F1F5F9' }, containerStyle]}>
      {tokenReady ? (
        <Image
          source={needsAuth && token ? { uri, headers: { Authorization: `Bearer ${token}` } } : { uri }}
          style={style}
          resizeMode={resizeMode}
          onLoadStart={() => setLoading(true)}
          onLoadEnd={() => setLoading(false)}
          onError={() => {
            setLoading(false);
            setFailed(true);
          }}
        />
      ) : (
        <View style={style} />
      )}
      {loading && (
        <View
          style={{
            position: 'absolute',
            inset: 0,
            justifyContent: 'center',
            alignItems: 'center',
            backgroundColor: 'rgba(241,245,249,0.75)',
          }}
        >
          <ActivityIndicator size="small" color="#7A131A" />
        </View>
      )}
    </View>
  );
}
