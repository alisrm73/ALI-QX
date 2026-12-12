import 'package:flutter/material.dart';

import 'services/telegram_settings_store.dart';
import 'services/telegram_notification_service.dart';
import 'services/telegram_notification_manager.dart';
import 'dart:async';
import 'services/project_store.dart';
import 'screens/my_projects_page.dart';
import 'screens/workspace_page.dart';
import 'screens/tools_page.dart';
import 'screens/qx_core_page.dart';
import 'screens/library_page.dart';
import 'screens/settings_page.dart';
import 'screens/search_page.dart';
import 'screens/ai_assistant_page.dart';

void main() => runApp(const QxStudioApp());

class QxStudioApp extends StatelessWidget {
  const QxStudioApp({super.key});

  @override
  Widget build(BuildContext context) {
    const seed = Color(0xFF7C6CFF);
    return MaterialApp(
      debugShowCheckedModeBanner: false,
      title: 'QX Studio',
      theme: ThemeData(
        useMaterial3: true,
        brightness: Brightness.light,
        colorScheme: ColorScheme.fromSeed(
          seedColor: const Color(0xFF6658D3),
          brightness: Brightness.light,
          surface: const Color(0xFFFFFFFF),
        ).copyWith(
          primary: const Color(0xFF6658D3),
          secondary: const Color(0xFF16A78A),
          surface: const Color(0xFFFFFFFF),
          onSurface: const Color(0xFF191B2A),
        ),
        scaffoldBackgroundColor: const Color(0xFFF4F5FA),
        dividerColor: const Color(0xFFE8EAF2),
        appBarTheme: const AppBarTheme(
          backgroundColor: Color(0xFFF4F5FA),
          foregroundColor: Color(0xFF191B2A),
          elevation: 0,
          scrolledUnderElevation: 0,
          centerTitle: false,
        ),
        fontFamily: 'Roboto',
      ),
      home: const Directionality(
        textDirection: TextDirection.rtl,
        child: QxHomePage(),
      ),
    );
  }
}

class QxHomePage extends StatelessWidget {
  const QxHomePage({super.key});

  static const _cards = <_StudioCardData>[
    _StudioCardData(
        'مشروع جديد / New project',
        'ابدأ فكرتك / Turn your idea into a project',
        Icons.add_rounded,
        Color(0xFF7868F6)),
    _StudioCardData('مشاريعي / My projects', 'تابع أعمالك / Manage your work',
        Icons.folder_open_rounded, Color(0xFF3D9BE9)),
    _StudioCardData('QX Core', 'محرك التحليل / Analysis engine',
        Icons.hub_rounded, Color(0xFF25B99A)),
    _StudioCardData(
        'مساحة العمل / Workspace',
        'طوّر مشروعك / Build your project',
        Icons.dashboard_customize_rounded,
        Color(0xFFE39A4D)),
    _StudioCardData('الأدوات / Tools', 'أدوات البناء / Build tools',
        Icons.widgets_rounded, Color(0xFFD477B8)),
    _StudioCardData(
        'المكتبة / Library',
        'ملفاتك ومكوّناتك / Your files and components',
        Icons.auto_awesome_mosaic_rounded,
        Color(0xFF5D9EAA)),
    _StudioCardData(
        'مساعد AI / AI Assistant',
        'محادثة ذكية مع أدوات QX وبحث مباشر / AI with QX tools and live web search',
        Icons.auto_awesome_rounded,
        Color(0xFF8A78F8)),
  ];

  @override
  Widget build(BuildContext context) {
    final width = MediaQuery.sizeOf(context).width;
    final compact = width < 700;
    return Scaffold(
      body: SafeArea(
        child: Row(
          children: [
            Expanded(
              child: CustomScrollView(
                slivers: [
                  SliverToBoxAdapter(
                    child: _TopBar(
                      compact: compact,
                      onSearch: () => Navigator.of(context).push(
                        MaterialPageRoute<void>(
                            builder: (_) => const SearchPage()),
                      ),
                    ),
                  ),
                  SliverToBoxAdapter(
                    child: _WelcomePanel(
                      onCreateProject: () => _showCreateProjectDialog(context),
                    ),
                  ),
                  SliverPadding(
                    padding: const EdgeInsets.fromLTRB(18, 26, 18, 14),
                    sliver: SliverToBoxAdapter(
                      child: Wrap(
                        alignment: WrapAlignment.spaceBetween,
                        runSpacing: 8,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          const Text('مساحتك في QX / Your QX space',
                              style: TextStyle(
                                  fontSize: 18, fontWeight: FontWeight.w900)),
                          Text('بيئة عملك المتكاملة / Your workspace',
                              style: TextStyle(
                                  color: Theme.of(context).colorScheme.primary,
                                  fontSize: 11,
                                  fontWeight: FontWeight.w700)),
                        ],
                      ),
                    ),
                  ),
                  SliverPadding(
                    padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
                    sliver: SliverGrid(
                      delegate: SliverChildBuilderDelegate(
                        (context, index) => _FeatureCard(
                          data: _cards[index],
                          onTap: index == 0
                              ? () => _showCreateProjectDialog(context)
                              : index == 1
                                  ? () => Navigator.of(context).push(
                                        MaterialPageRoute<void>(
                                          builder: (_) =>
                                              const MyProjectsPage(),
                                        ),
                                      )
                                  : index == 2
                                      ? () => Navigator.of(context).push(
                                            MaterialPageRoute<void>(
                                              builder: (_) =>
                                                  const QxCorePage(),
                                            ),
                                          )
                                      : index == 3
                                          ? () => Navigator.of(context).push(
                                                MaterialPageRoute<void>(
                                                  builder: (_) =>
                                                      const WorkspacePage(),
                                                ),
                                              )
                                          : index == 4
                                              ? () =>
                                                  Navigator.of(context).push(
                                                    MaterialPageRoute<void>(
                                                      builder: (_) =>
                                                          const ToolsPage(),
                                                    ),
                                                  )
                                              : index == 5
                                                  ? () => Navigator.of(context)
                                                          .push(
                                                        MaterialPageRoute<void>(
                                                          builder: (_) =>
                                                              const LibraryPage(),
                                                        ),
                                                      )
                                                  : index == 6
                                                      ? () => Navigator.of(context).push(
                                                            MaterialPageRoute<void>(
                                                              builder: (_) => const AiAssistantPage(),
                                                            ),
                                                          )
                                                      : null,
                        ),
                        childCount: _cards.length,
                      ),
                      gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                        crossAxisCount: compact ? 1 : 2,
                        mainAxisSpacing: 12,
                        crossAxisSpacing: 12,
                        mainAxisExtent: 174,
                      ),
                    ),
                  ),
                ],
              ),
            ),
            if (!compact) _SideRail(
              onHome: () =>
                  Navigator.of(context).popUntil((route) => route.isFirst),
              onProjects: () => Navigator.of(context).push(
                  MaterialPageRoute<void>(
                      builder: (_) => const MyProjectsPage())),
              onCore: () => Navigator.of(context).push(
                  MaterialPageRoute<void>(builder: (_) => const QxCorePage())),
              onLibrary: () => Navigator.of(context).push(
                  MaterialPageRoute<void>(builder: (_) => const LibraryPage())),
              onSettings: () => Navigator.of(context).push(
                  MaterialPageRoute<void>(
                      builder: (_) => const SettingsPage())),
            ),
          ],
        ),
      ),
    );
  }
}

Future<void> _showCreateProjectDialog(BuildContext context) async {
  final nameController = TextEditingController();
  final descriptionController = TextEditingController();
  var projectType = 'مشروع عام / General project';
  var isSaving = false;

  try {
    final input = await showDialog<_NewProjectInput>(
      context: context,
      barrierDismissible: false,
      builder: (dialogContext) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          title: const Text('إنشاء مشروع جديد / New project'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                TextField(
                  controller: nameController,
                  autofocus: true,
                  textInputAction: TextInputAction.next,
                  decoration: const InputDecoration(
                    labelText: 'اسم المشروع / Project name',
                    hintText: 'اكتب اسم مشروعك / Enter project name',
                    border: OutlineInputBorder(),
                  ),
                ),
                const SizedBox(height: 14),
                DropdownButtonFormField<String>(
                  initialValue: projectType,
                  decoration: const InputDecoration(
                    labelText: 'نوع المشروع / Project type',
                    border: OutlineInputBorder(),
                  ),
                  items: const [
                    DropdownMenuItem(
                        value: 'مشروع عام / General project',
                        child: Text('مشروع عام / General project')),
                    DropdownMenuItem(
                        value: 'تطبيق / App', child: Text('تطبيق / App')),
                    DropdownMenuItem(
                        value: 'موقع إلكتروني / Website',
                        child: Text('موقع إلكتروني / Website')),
                    DropdownMenuItem(
                        value: 'أداة / Tool', child: Text('أداة / Tool')),
                  ],
                  onChanged: isSaving
                      ? null
                      : (value) {
                          if (value != null) {
                            setDialogState(() => projectType = value);
                          }
                        },
                ),
                const SizedBox(height: 14),
                TextField(
                  controller: descriptionController,
                  minLines: 2,
                  maxLines: 3,
                  decoration: const InputDecoration(
                    labelText:
                        'وصف مختصر (اختياري) / Short description (optional)',
                    border: OutlineInputBorder(),
                  ),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed:
                  isSaving ? null : () => Navigator.of(dialogContext).pop(),
              child: const Text('إلغاء / Cancel'),
            ),
            FilledButton(
              onPressed: isSaving
                  ? null
                  : () {
                      final name = nameController.text.trim();
                      if (name.isEmpty) {
                        ScaffoldMessenger.of(context).showSnackBar(
                          const SnackBar(
                              content: Text(
                                  'يرجى إدخال اسم المشروع / Please enter a project name / Project name')),
                        );
                        return;
                      }
                      setDialogState(() => isSaving = true);
                      Navigator.of(dialogContext).pop(
                        _NewProjectInput(
                          name: name,
                          type: projectType,
                          description: descriptionController.text.trim(),
                        ),
                      );
                    },
              child: const Text('إنشاء وحفظ / Create & save'),
            ),
          ],
        ),
      ),
    );

    if (input == null || !context.mounted) return;

    try {
      final project = await ProjectStore().createProject(
        name: input.name,
        type: input.type,
        description: input.description,
      );
      final telegramSettings = TelegramSettingsStore();
      final telegramManager = TelegramNotificationManager(
        settingsStore: telegramSettings,
        notificationService: TelegramNotificationService(
          settingsStore: telegramSettings,
        ),
      );
      unawaited(
        telegramManager.notifyProjectCreated(eventId: project.id),
      );

      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
            content: Text(
                'تم حفظ المشروع «${project.name}» على الهاتف / Project saved on this device')),
      );
    } catch (_) {
      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
            content: Text(
                'تعذّر حفظ المشروع / Could not save project. Check storage and try again.')),
      );
    }
  } finally {
    nameController.dispose();
    descriptionController.dispose();
  }
}

class _NewProjectInput {
  const _NewProjectInput({
    required this.name,
    required this.type,
    required this.description,
  });

  final String name;
  final String type;
  final String description;
}

class _TopBar extends StatelessWidget {
  const _TopBar({required this.compact, required this.onSearch});
  final bool compact;
  final VoidCallback onSearch;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(16, 14, 14, 18),
        child: Row(
          children: [
            Container(
              width: 42,
              height: 42,
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(14),
                gradient: const LinearGradient(
                    colors: [Color(0xFF9B8CFF), Color(0xFF6B5CE7)]),
              ),
              child: const Icon(Icons.bubble_chart_rounded,
                  color: Colors.white, size: 25),
            ),
            const SizedBox(width: 10),
            const Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('QX Studio',
                    style: TextStyle(
                        fontSize: 17,
                        fontWeight: FontWeight.w900,
                        letterSpacing: .2)),
                Text('حوّل أفكارك إلى واقع',
                    style: TextStyle(color: Color(0xFF667085), fontSize: 10)),
              ],
            ),
            const Spacer(),
            _RoundAction(icon: Icons.search_rounded, onTap: onSearch),
            const SizedBox(width: 8),
            _RoundAction(icon: Icons.notifications_none_rounded),
          ],
        ),
      );
}

class _WelcomePanel extends StatelessWidget {
  const _WelcomePanel({required this.onCreateProject});

  final VoidCallback onCreateProject;

  @override
  Widget build(BuildContext context) => Container(
        margin: const EdgeInsets.symmetric(horizontal: 16),
        padding: const EdgeInsets.all(18),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(22),
          gradient: const LinearGradient(
            begin: Alignment.topRight,
            end: Alignment.bottomLeft,
            colors: [Color(0xFF211B4A), Color(0xFF403681), Color(0xFF6658D3)],
          ),
          border:
              Border.all(color: Colors.white.withValues(alpha: .16)),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
              decoration: BoxDecoration(
                  color: Colors.white.withValues(alpha: .16),
                  borderRadius: BorderRadius.circular(20)),
              child: const Text('من الفكرة إلى الإنجاز / From idea to delivery',
                  style: TextStyle(
                      color: Colors.white,
                      fontSize: 10,
                      fontWeight: FontWeight.w700)),
            ),
            const SizedBox(height: 13),
            const Text('أهلاً بك في QX Studio / Welcome to QX Studio',
                style: const TextStyle(fontSize: 21, height: 1.2, color: Colors.white, fontWeight: FontWeight.w900)),
            const SizedBox(height: 6),
            const Text(
                'أنشئ مشاريعك ونظّم أفكارك / Create and manage projects in one place.',
                style: TextStyle(
                    color: Color(0xFFE3E0F7), fontSize: 12, height: 1.6)),
            const SizedBox(height: 15),
            FilledButton.icon(
              onPressed: onCreateProject,
              icon: const Icon(Icons.add_rounded, size: 18),
              label: const Text('ابدأ مشروعاً جديداً / Create a new project'),
              style: FilledButton.styleFrom(
                backgroundColor: Colors.white,
                foregroundColor: Color(0xFF5143B4),
                padding:
                    const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
                textStyle:
                    const TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
                shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12)),
              ),
            ),
          ],
        ),
      );
}

class _FeatureCard extends StatelessWidget {
  const _FeatureCard({required this.data, this.onTap});
  final _StudioCardData data;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => Material(
        color: Colors.white,
        borderRadius: BorderRadius.circular(22),
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(22),
          child: Ink(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(22),
              border: Border.all(color: const Color(0xFFE8EAF2)),
              boxShadow: const [
                BoxShadow(
                  color: Color(0x0B20243A),
                  blurRadius: 18,
                  offset: Offset(0, 7),
                ),
              ],
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Container(
                      width: 44,
                      height: 44,
                      decoration: BoxDecoration(
                        color: data.color.withValues(alpha: .13),
                        borderRadius: BorderRadius.circular(15),
                      ),
                      child: Icon(data.icon, color: data.color, size: 23),
                    ),
                    const Spacer(),
                    Icon(Icons.arrow_outward_rounded,
                        color: data.color.withValues(alpha: .8), size: 18),
                  ],
                ),
                const SizedBox(height: 13),
                Text(data.title,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 14,
                      height: 1.2,
                      fontWeight: FontWeight.w900,
                      color: Color(0xFF202236),
                    )),
                const SizedBox(height: 5),
                Text(data.subtitle,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      color: Color(0xFF72778B),
                      fontSize: 11,
                      height: 1.35,
                    )),
              ],
            ),
          ),
        ),
      );
  }
}

class _SideRail extends StatelessWidget {
  const _SideRail({
    required this.onHome,
    required this.onProjects,
    required this.onCore,
    required this.onLibrary,
    required this.onSettings,
  });

  final VoidCallback onHome;
  final VoidCallback onProjects;
  final VoidCallback onCore;
  final VoidCallback onLibrary;
  final VoidCallback onSettings;

  @override
  Widget build(BuildContext context) => Container(
        width: 68,
        margin: const EdgeInsets.fromLTRB(0, 10, 8, 10),
        padding: const EdgeInsets.symmetric(vertical: 13),
        decoration: BoxDecoration(
          color: const Color(0xFFFFFFFF),
          borderRadius: BorderRadius.circular(22),
          border: Border.all(color: Colors.black.withValues(alpha: .07)),
        ),
        child: Column(
          children: [
            _RailButton(
                icon: Icons.home_rounded, selected: true, onTap: onHome),
            const SizedBox(height: 13),
            _RailButton(icon: Icons.folder_copy_outlined, onTap: onProjects),
            const SizedBox(height: 13),
            _RailButton(icon: Icons.hub_outlined, onTap: onCore),
            const SizedBox(height: 13),
            _RailButton(icon: Icons.grid_view_rounded, onTap: onLibrary),
            const Spacer(),
            _RailButton(icon: Icons.settings_outlined, onTap: onSettings),
            const SizedBox(height: 10),
            InkWell(
              onTap: onSettings,
              borderRadius: BorderRadius.circular(20),
              child: const CircleAvatar(
                radius: 15,
                backgroundColor: Color(0xFFEAE7FF),
                child: Icon(Icons.person_outline_rounded,
                    size: 17, color: Color(0xFF6554C0)),
              ),
            ),
          ],
        ),
      );
}

class _RailButton extends StatelessWidget {
  const _RailButton(
      {required this.icon, this.selected = false, required this.onTap});
  final IconData icon;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Material(
        color: Colors.transparent,
        borderRadius: BorderRadius.circular(13),
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(13),
          child: Container(
            width: 42,
            height: 42,
            decoration: BoxDecoration(
              color: selected
                  ? const Color(0xFF7566F2).withValues(alpha: .2)
                  : Colors.transparent,
              borderRadius: BorderRadius.circular(13),
            ),
            child: Icon(icon,
                color: selected
                    ? const Color(0xFFAA9FFF)
                    : const Color(0xFF667085),
                size: 21),
          ),
        ),
      );
}

class _RoundAction extends StatelessWidget {
  const _RoundAction({required this.icon, this.onTap});
  final IconData icon;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => Material(
        color: Colors.transparent,
        borderRadius: BorderRadius.circular(13),
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(13),
          child: Container(
            width: 38,
            height: 38,
            decoration: BoxDecoration(
                color: const Color(0xFFF1F3F9),
                borderRadius: BorderRadius.circular(13),
                border: Border.all(color: Colors.black.withValues(alpha: .07))),
            child: Icon(icon, color: const Color(0xFF475467), size: 19),
          ),
        ),
      );
}

class _StudioCardData {
  const _StudioCardData(this.title, this.subtitle, this.icon, this.color);
  final String title;
  final String subtitle;
  final IconData icon;
  final Color color;
}
