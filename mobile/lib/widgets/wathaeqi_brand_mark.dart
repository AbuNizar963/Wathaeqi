import 'package:flutter/material.dart';

/// Shared Wathaeqi brand icon used by the login screen, app bar, and drawer.
class WathaeqiBrandMark extends StatelessWidget {
  const WathaeqiBrandMark({
    super.key,
    required this.size,
    this.borderRadius = const BorderRadius.all(Radius.circular(14)),
    this.semanticLabel = 'شعار وثائقي',
  });

  final double size;
  final BorderRadius borderRadius;
  final String semanticLabel;

  @override
  Widget build(BuildContext context) => Semantics(
    image: true,
    label: semanticLabel,
    child: SizedBox.square(
      dimension: size,
      child: ClipRRect(
        borderRadius: borderRadius,
        child: Image.asset(
          'assets/wathaeqi-app-icon.png',
          width: size,
          height: size,
          fit: BoxFit.cover,
          filterQuality: FilterQuality.medium,
          gaplessPlayback: true,
          excludeFromSemantics: true,
        ),
      ),
    ),
  );
}
