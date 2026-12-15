# Mapping de manette

Le mode **Joystick gauche → touches clavier** est enregistré séparément pour chaque jeu.

- `ZQSD` : gauche Q, droite D, haut Z, bas S.
- `WASD` : gauche A, droite D, haut W, bas S.
- `Flèches` : touches directionnelles du clavier.
- Les diagonales enfoncent deux directions simultanément.
- Une zone morte de 22 % évite les mouvements involontaires autour du centre du stick.
- NOVA lit la manette avec Gilrs et injecte les touches au niveau du système avec Enigo pendant que le jeu est en cours.

Branche la manette avant de lancer le jeu. Le jeu doit rester la fenêtre au premier plan pour recevoir les touches. Le mapping actuel concerne le joystick gauche ; les boutons et le joystick droit ne sont pas encore configurables.

Sous Linux, le workflow installe `libudev-dev` et `libxdo-dev` pour les bibliothèques nécessaires. Sur une session Wayland, l'injection clavier peut dépendre du compositeur et des permissions disponibles ; la prise en charge doit être confirmée sur la machine cible.
