import React from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import {
  Home,
  Calendar,
  HandCoins,
  UserCheck,
  FileText,
  ArrowLeft
} from 'lucide-react-native';

import HomeScreen from '../screens/HomeScreen';
import MeetingScreen from '../screens/MeetingScreen';
import LoansScreen from '../screens/LoansScreen';
import CkycScreen from '../screens/CkycScreen';
import ReportsScreen from '../screens/ReportsScreen';

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

function BottomTabs() {
  return (
    <Tab.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: '#FFFFFF' },
        headerShadowVisible: false,
        headerTitleStyle: { fontWeight: '900', color: '#165A3E', fontSize: 17 },
        tabBarStyle: {
          backgroundColor: '#FFFFFF',
          borderTopWidth: 1,
          borderTopColor: '#E2E8F0',
          height: 64,
          paddingBottom: 8,
          paddingTop: 8
        },
        tabBarActiveTintColor: '#165A3E',
        tabBarInactiveTintColor: '#64748B',
        tabBarLabelStyle: { fontWeight: '800', fontSize: 10 }
      }}
    >
      <Tab.Screen
        name="HomeTab"
        component={HomeScreen}
        options={{
          title: 'सखीनिधि (SakhiNidhi)',
          tabBarLabel: 'होम',
          tabBarIcon: ({ color, size }) => <Home size={size} color={color} strokeWidth={2.4} />
        }}
      />
      <Tab.Screen
        name="MeetingTab"
        component={MeetingScreen}
        options={{
          title: 'साप्ताहिक बैठक',
          tabBarLabel: 'बैठक',
          tabBarIcon: ({ color, size }) => <Calendar size={size} color={color} strokeWidth={2.4} />
        }}
      />
      <Tab.Screen
        name="LoansTab"
        component={LoansScreen}
        options={{
          title: 'ऋण व किस्त',
          tabBarLabel: 'ऋण',
          tabBarIcon: ({ color, size }) => <HandCoins size={size} color={color} strokeWidth={2.4} />
        }}
      />
      <Tab.Screen
        name="CkycTab"
        component={CkycScreen}
        options={{
          title: 'सचिव CKYC केंद्र',
          tabBarLabel: 'CKYC',
          tabBarIcon: ({ color, size }) => <UserCheck size={size} color={color} strokeWidth={2.4} />
        }}
      />
      <Tab.Screen
        name="ReportsTab"
        component={ReportsScreen}
        options={{
          title: 'रिपोर्ट व पासबुक',
          tabBarLabel: 'रिपोर्ट',
          tabBarIcon: ({ color, size }) => <FileText size={size} color={color} strokeWidth={2.4} />
        }}
      />
    </Tab.Navigator>
  );
}

export default function RootNavigator() {
  return (
    <NavigationContainer>
      <Stack.Navigator
        screenOptions={{
          animation: 'slide_from_right',
          headerStyle: { backgroundColor: '#FFFFFF' },
          headerShadowVisible: false,
          headerTitleStyle: { fontWeight: '900', color: '#165A3E', fontSize: 17 },
          headerTintColor: '#165A3E'
        }}
      >
        <Stack.Screen
          name="MainTabs"
          component={BottomTabs}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="Meeting"
          component={MeetingScreen}
          options={{ title: 'साप्ताहिक बैठक रजिस्टर' }}
        />
        <Stack.Screen
          name="Loans"
          component={LoansScreen}
          options={{ title: 'ऋण व किस्त खाता' }}
        />
        <Stack.Screen
          name="CKYC"
          component={CkycScreen}
          options={{ title: 'सदस्य CKYC केंद्र' }}
        />
        <Stack.Screen
          name="Reports"
          component={ReportsScreen}
          options={{ title: 'पासबुक व रिपोर्ट डाउनलोड' }}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

