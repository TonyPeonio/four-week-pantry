import type { Recipe, Slot } from '../domain/types.ts';

const SLOT: Record<string, Slot> = { b: 'breakfast', l: 'lunch', d: 'dinner', s: 'snack' };

/**
 * One standard serving of each recipe. Amounts are edible grams before cooking; the site scales them to each person.
 * Flags: c = cooked with heat, b = keeps three days once made, so it can be cooked once and eaten twice.
 */
function recipe(
  id: string, name: string, slots: string, active: number, total: number, quality: number, flags: string,
  items: string, steps: string[],
): Recipe {
  return {
    id, name, active, total, quality, steps,
    slots: [...slots].map((s) => SLOT[s]!),
    cooked: flags.includes('c'),
    batch: flags.includes('b'),
    items: items.trim().split(/\s+/).map((pair) => {
      const [ingredient, grams] = pair.split(':');
      return { id: ingredient!, grams: Number(grams) };
    }),
  };
}

export const RECIPES: readonly Recipe[] = [
  // ---- Breakfast --------------------------------------------------------------------------------------------------
  recipe('overnight-oats', 'Blueberry overnight oats', 'b', 5, 5, 3, 'b',
    'oats:60 greek_yogurt:120 milk:150 fz_blueberries:80 chia:12 honey:8', [
      'Stir the oats, yogurt, milk, chia and honey together in a jar or lidded bowl.',
      'Top with the frozen blueberries, cover, and refrigerate overnight.',
      'Stir and eat cold. Keeps three days in the fridge.',
    ]),
  recipe('pb-banana-oatmeal', 'Peanut butter banana oatmeal', 'b', 5, 10, 2, 'c',
    'oats:60 milk:260 bananas:100 peanut_butter:18 cinnamon:1', [
      'Simmer the oats in the milk for about 5 minutes, stirring, until creamy.',
      'Stir in the peanut butter and cinnamon.',
      'Slice the banana over the top.',
    ]),
  recipe('veggie-scramble', 'Spinach pepper scramble with toast', 'b', 12, 15, 3, 'c',
    'eggs:100 fz_spinach:70 bell_peppers:50 cheddar:15 ww_bread:65 olive_oil:4 oranges:140', [
      'Warm the oil and soften the peppers for 3 minutes. Add the spinach and cook off its water.',
      'Pour in the beaten eggs and stir gently until fully set. Fold in the cheddar.',
      'Serve with toast and orange wedges.',
    ]),
  recipe('strawberry-crunch', 'Strawberry yogurt crunch', 'b', 5, 5, 3, '',
    'greek_yogurt:230 fz_strawberries:140 bran_flakes:40 almonds:18 honey:8', [
      'Thaw the strawberries overnight in the fridge, or microwave for a minute.',
      'Spoon the yogurt into a bowl and top with strawberries, bran flakes, chopped almonds and honey.',
    ]),
  recipe('bran-banana', 'Bran flakes with banana and walnuts', 'b', 3, 3, 1, '',
    'bran_flakes:60 milk:300 bananas:110 walnuts:14', [
      'Pour the bran flakes into a bowl and add the milk.',
      'Top with sliced banana and walnuts.',
    ]),
  recipe('breakfast-burrito', 'Egg and black bean burrito', 'b', 15, 20, 2, 'cb',
    'ww_tortilla:60 eggs:85 black_beans:90 cheddar:15 salsa:35 bell_peppers:50 bananas:80', [
      'Soften the peppers in a dry nonstick pan, then add the beans and simmer until thick.',
      'Add the beaten eggs and stir until fully set.',
      'Divide between warm tortillas with cheddar and salsa, then roll. Reheat leftovers to 165°F.',
      'Serve with a banana.',
    ]),
  recipe('mango-cottage', 'Mango cottage cheese bowl', 'b', 5, 5, 3, '',
    'cottage_cheese:200 fz_mango:150 walnuts:15 ww_bread:55 chia:8', [
      'Thaw the mango overnight in the fridge, or microwave for a minute.',
      'Spoon over the cottage cheese and top with walnuts and chia.',
      'Serve with toast.',
    ]),
  recipe('green-smoothie', 'Mango spinach smoothie with toast', 'b', 8, 8, 2, '',
    'milk:270 bananas:90 fz_spinach:60 fz_mango:100 ww_bread:50 peanut_butter:16', [
      'Blend the milk, banana, spinach and mango until smooth.',
      'Spread the toast with peanut butter and serve alongside.',
    ]),
  recipe('blueberry-pancakes', 'Whole-wheat blueberry pancakes', 'b', 20, 25, 3, 'cb',
    'ww_flour:65 milk:140 eggs:45 baking_powder:3 fz_blueberries:80 greek_yogurt:100 butter:5 honey:8', [
      'Whisk the flour and baking powder, then stir in the milk and eggs until just combined.',
      'Fold in the blueberries. Cook in a little butter over medium heat, about 2 minutes a side.',
      'Serve with Greek yogurt and honey. Extra pancakes reheat well in a toaster.',
    ]),
  recipe('potato-hash', 'Potato, egg and spinach hash', 'b', 20, 25, 2, 'c',
    'potatoes:200 eggs:90 bell_peppers:50 onions:35 fz_spinach:60 canola_oil:7 milk:200', [
      'Microwave the diced potatoes for 4 minutes, then brown them in the oil for 8 minutes.',
      'Add the onion, pepper and spinach and cook until soft.',
      'Crack in the eggs, cover, and cook until whites and yolks are firm. Serve with a glass of milk.',
    ]),
  recipe('avocado-toast', 'Avocado toast with eggs', 'b', 10, 12, 4, 'c',
    'ww_bread:75 avocado:55 eggs:90 tomatoes:70 milk:200', [
      'Boil the eggs for 10 minutes, cool, peel and slice.',
      'Mash the avocado onto toast and top with tomato and egg.',
      'Serve with a glass of milk.',
    ]),
  recipe('tofu-scramble', 'Tofu and black bean scramble', 'b', 12, 15, 2, 'cb',
    'tofu:140 black_beans:90 fz_spinach:70 bell_peppers:50 corn_tortilla:52 salsa:30 olive_oil:5 cumin:1 oranges:140', [
      'Crumble the tofu into the hot oil with the cumin and cook for 5 minutes.',
      'Add the peppers, spinach and beans and cook until thick.',
      'Serve in warm tortillas with salsa, and an orange on the side.',
    ]),
  recipe('blueberry-parfait', 'Fresh blueberry almond parfait', 'b', 5, 5, 5, '',
    'greek_yogurt:220 blueberries:120 oats:40 almonds:18 honey:10', [
      'Toast the oats and almonds in a dry pan for 4 minutes and let them cool.',
      'Layer with the yogurt, blueberries and honey.',
    ]),

  // ---- Lunch ------------------------------------------------------------------------------------------------------
  recipe('chicken-rice-bowl', 'Chicken, bean and rice bowl', 'ld', 20, 40, 3, 'cb',
    'chicken_thigh:120 brown_rice:65 black_beans:100 fz_corn:60 cabbage:60 salsa:40 cheddar:12 olive_oil:5 cumin:1', [
      'Cook the rice. Season the chicken with cumin and sear in the oil until it reaches 165°F, then slice.',
      'Warm the beans and corn together.',
      'Build bowls with rice, beans, shredded cabbage, chicken, salsa and cheddar.',
    ]),
  recipe('tuna-sandwich', 'Tuna salad sandwich with carrots and apple', 'l', 10, 10, 2, '',
    'tuna_can:85 mayo:14 ww_bread:85 romaine:30 carrots:80 apples:150', [
      'Drain the tuna and mix it with the mayonnaise.',
      'Build sandwiches with the lettuce.',
      'Serve with carrot sticks and an apple.',
    ]),
  recipe('lentil-soup', 'Lentil and spinach soup with toast', 'ld', 15, 45, 1, 'cb',
    'lentils:70 carrots:70 onions:50 diced_tomatoes:120 fz_spinach:80 broth:260 olive_oil:9 garlic:3 cumin:1 ww_bread:50 parmesan:6', [
      'Soften the onion, carrot and garlic in the oil for 6 minutes. Stir in the cumin.',
      'Add the lentils, tomatoes and broth. Simmer 25 minutes until tender.',
      'Stir in the spinach until hot. Finish with parmesan and serve with toast.',
    ]),
  recipe('chickpea-quinoa', 'Chickpea quinoa salad with feta', 'l', 15, 30, 4, 'b',
    'chickpeas:120 quinoa:50 cucumbers:100 tomatoes:100 romaine:60 feta:25 olive_oil:9 lemon_juice:15 oregano:1', [
      'Rinse and cook the quinoa, then let it cool.',
      'Drain and rinse the chickpeas. Toss with the quinoa, cucumber, tomato, oil, lemon and oregano.',
      'Serve over romaine with the feta.',
    ]),
  recipe('salmon-wrap', 'Canned salmon wrap with orange', 'l', 10, 10, 3, '',
    'salmon_can:95 greek_yogurt:35 lemon_juice:6 ww_tortilla:70 romaine:45 carrots:70 oranges:150', [
      'Mash the salmon, soft bones included (they supply calcium), with the yogurt and lemon.',
      'Roll up in tortillas with the lettuce and grated carrot.',
      'Serve with an orange.',
    ]),
  recipe('bean-quesadilla', 'Black bean and pepper quesadilla', 'ld', 15, 20, 2, 'c',
    'ww_tortilla:75 black_beans:130 mozzarella:40 bell_peppers:60 fz_spinach:70 salsa:40 greek_yogurt:45', [
      'Simmer the beans, peppers and spinach until thick and nearly dry.',
      'Spread over half of each tortilla with the mozzarella and fold.',
      'Toast in a dry pan until crisp. Serve with salsa and yogurt.',
    ]),
  recipe('chicken-noodle', 'Chicken noodle vegetable soup', 'ld', 20, 40, 2, 'cb',
    'chicken_breast:110 pasta:45 carrots:80 onions:45 fz_peas:70 broth:320 olive_oil:7 garlic:3 ww_bread:55', [
      'Soften the onion, carrot and garlic in the oil.',
      'Add the broth and chicken and simmer until the chicken reaches 165°F. Lift out and shred.',
      'Cook the pasta in the broth, return the chicken with the peas, and heat through. Serve with toast.',
    ]),
  recipe('edamame-rice', 'Edamame egg fried rice', 'ld', 15, 20, 2, 'cb',
    'white_rice:65 eggs:75 edamame:75 fz_mixed_veg:130 soy_sauce:7 canola_oil:8 garlic:3', [
      'Cook the rice, ideally ahead, and refrigerate it within an hour.',
      'Fry the garlic and vegetables with the edamame until hot. Push aside and scramble the eggs until set.',
      'Add the rice and soy sauce and fry until steaming.',
    ]),
  recipe('hummus-chicken-wrap', 'Hummus chicken wrap with grapes', 'l', 12, 20, 4, 'c',
    'ww_tortilla:70 hummus:45 chicken_breast:90 spinach:45 cucumbers:60 bell_peppers:50 grapes:130', [
      'Sear or bake the chicken to 165°F, cool slightly and slice.',
      'Spread the tortillas with hummus, fill with the vegetables and chicken, and roll.',
      'Serve with grapes.',
    ]),
  recipe('loaded-potato', 'Loaded baked potato with broccoli', 'ld', 10, 25, 1, 'c',
    'potatoes:350 cottage_cheese:130 fz_broccoli:150 cheddar:25 butter:4', [
      'Prick the potatoes and microwave 8 to 10 minutes, or bake at 400°F for an hour, until soft.',
      'Steam the broccoli.',
      'Split the potatoes and fill with butter, cottage cheese, broccoli and cheddar.',
    ]),
  recipe('minestrone', 'Kidney bean minestrone', 'ld', 15, 40, 1, 'cb',
    'kidney_beans:160 ww_pasta:45 crushed_tomatoes:150 carrots:60 onions:45 fz_green_beans:70 fz_spinach:60 broth:180 olive_oil:9 parmesan:12 oregano:1 ww_bread:35', [
      'Soften the onion and carrot in the oil with the oregano.',
      'Add the tomatoes, broth, beans and green beans and simmer 15 minutes.',
      'Add the pasta and cook until tender, then the spinach. Serve with parmesan and toast.',
    ]),
  recipe('pork-sandwich', 'Pulled pork sandwich with slaw', 'ld', 20, 240, 3, 'cb',
    'pork_shoulder:110 ww_bread:85 cabbage:90 carrots:50 mayo:9 tomato_paste:15 honey:5 apples:140', [
      'Slow-cook the pork with the tomato paste, honey and a cup of water on low for 7 hours, or high for 4, to at least 195°F. Shred.',
      'Toss the shredded cabbage and carrot with the mayonnaise.',
      'Pile onto toasted bread and serve with an apple.',
    ]),
  recipe('pb-banana-sandwich', 'Peanut butter banana sandwich with milk', 'l', 5, 5, 1, '',
    'peanut_butter:32 ww_bread:85 bananas:100 milk:250 carrots:90', [
      'Spread the bread with peanut butter and add sliced banana.',
      'Serve with carrot sticks and a glass of milk.',
    ]),

  // ---- Dinner -----------------------------------------------------------------------------------------------------
  recipe('sheet-pan-chicken', 'Sheet-pan chicken, potatoes and broccoli', 'd', 15, 45, 3, 'c',
    'chicken_thigh:165 potatoes:300 broccoli:170 olive_oil:14 garlic_powder:2 salt:1 oregano:1', [
      'Heat the oven to 425°F. Toss the cubed potatoes with half the oil and seasoning and roast 15 minutes.',
      'Add the chicken and broccoli with the rest of the oil and seasoning.',
      'Roast 20 minutes more, until the chicken reaches 165°F.',
    ]),
  recipe('beef-chili', 'Beef and two-bean chili', 'dl', 20, 50, 2, 'cb',
    'ground_beef:95 kidney_beans:130 black_beans:90 crushed_tomatoes:170 onions:50 bell_peppers:50 chili_powder:4 cumin:1 white_rice:45 cheddar:12', [
      'Brown the beef with the onion and pepper to 160°F.',
      'Stir in the spices, then the tomatoes and beans. Simmer 30 minutes.',
      'Serve over rice with a little cheddar.',
    ]),
  recipe('salmon-green-beans', 'Lemon salmon with rice and green beans', 'd', 15, 40, 5, 'c',
    'salmon:155 brown_rice:65 fz_green_beans:190 olive_oil:5 lemon_juice:10 garlic_powder:1 salt:1', [
      'Thaw the salmon in the fridge overnight. Cook the rice.',
      'Roast the salmon at 400°F for 12 to 15 minutes, to 145°F.',
      'Sauté the green beans in the oil with garlic. Finish everything with lemon.',
    ]),
  recipe('turkey-bolognese', 'Turkey and mushroom spaghetti', 'dl', 20, 35, 3, 'cb',
    'ground_turkey:115 ww_pasta:85 marinara:150 onions:45 mushrooms:60 fz_spinach:70 parmesan:8 olive_oil:4', [
      'Brown the turkey with the onion and mushrooms in the oil to 165°F.',
      'Add the marinara and spinach and simmer 10 minutes.',
      'Serve over the pasta with parmesan.',
    ]),
  recipe('chicken-curry', 'Chicken and pea curry with rice', 'dl', 20, 40, 3, 'cb',
    'chicken_breast:140 white_rice:70 fz_peas:100 diced_tomatoes:140 onions:65 greek_yogurt:60 curry_powder:5 canola_oil:10 garlic:4 salt:1', [
      'Cook the rice. Soften the onion and garlic in the oil, then stir in the curry powder.',
      'Add the diced chicken and tomatoes and simmer 15 minutes, to 165°F.',
      'Add the peas until hot, take off the heat, and stir in the yogurt.',
    ]),
  recipe('shrimp-stir-fry', 'Shrimp and broccoli stir-fry', 'd', 15, 25, 4, 'c',
    'shrimp:150 white_rice:80 fz_broccoli:160 bell_peppers:80 carrots:60 soy_sauce:7 canola_oil:11 garlic:4', [
      'Thaw the shrimp in cold water. Cook the rice.',
      'Stir-fry the carrots, pepper and broccoli in half the oil until crisp-tender. Set aside.',
      'Cook the shrimp and garlic in the rest of the oil until pink and firm. Toss together with the soy sauce.',
    ]),
  recipe('pork-sweet-potato', 'Pork chops with sweet potato and cabbage', 'd', 15, 45, 3, 'c',
    'pork_loin:155 sweet_potatoes:280 cabbage:170 apples:60 canola_oil:7 garlic_powder:1 salt:1', [
      'Roast the sweet potato wedges at 425°F for 30 minutes.',
      'Sear the pork 4 to 5 minutes a side, to 145°F, and rest 3 minutes.',
      'Sauté the shredded cabbage and apple in the same pan until tender.',
    ]),
  recipe('turkey-tacos', 'Turkey and black bean tacos', 'd', 20, 25, 3, 'c',
    'ground_turkey:110 corn_tortilla:85 black_beans:100 cabbage:70 salsa:40 avocado:50 cheddar:12 chili_powder:3 cumin:1', [
      'Brown the turkey with the spices to 165°F. Stir in the beans and cook until thick.',
      'Warm the tortillas in a dry pan.',
      'Fill and top with shredded cabbage, avocado, salsa and cheddar.',
    ]),
  recipe('fish-tacos', 'Tilapia tacos with lime-style slaw', 'd', 20, 25, 4, 'c',
    'tilapia:155 corn_tortilla:85 cabbage:100 greek_yogurt:40 lemon_juice:8 avocado:50 salsa:30 black_beans:110 canola_oil:6 cilantro:5 cumin:1', [
      'Thaw the fish in the fridge. Season with cumin and sear in the oil to 145°F, until it flakes.',
      'Toss the shredded cabbage with the yogurt, lemon and cilantro.',
      'Serve in warm tortillas with avocado and salsa, and the warmed beans alongside.',
    ]),
  recipe('beef-stew', 'Slow-cooker beef stew', 'dl', 20, 300, 4, 'cb',
    'beef_chuck:150 potatoes:270 carrots:110 onions:60 fz_peas:70 tomato_paste:20 broth:200 canola_oil:7 garlic:3 salt:1 ww_bread:40', [
      'Brown the beef in the oil.',
      'Add everything except the peas and bread to the slow cooker. Cook on low 8 hours or high 5.',
      'Stir in the peas until hot. Serve with bread.',
    ]),
  recipe('spinach-ziti', 'Baked ziti with spinach', 'dl', 20, 50, 2, 'cb',
    'pasta:80 marinara:150 cottage_cheese:100 mozzarella:35 fz_spinach:110 parmesan:6 garlic:3', [
      'Boil the pasta 2 minutes short of done. Squeeze the thawed spinach dry.',
      'Mix the pasta with the marinara, cottage cheese, spinach and garlic.',
      'Top with the mozzarella and parmesan and bake at 375°F for 25 minutes.',
    ]),
  recipe('lentil-dal', 'Lentil dal with spinach and rice', 'dl', 15, 45, 1, 'cb',
    'lentils:80 white_rice:60 fz_spinach:100 diced_tomatoes:130 onions:60 curry_powder:5 canola_oil:12 greek_yogurt:60 garlic:4 salt:1', [
      'Soften the onion and garlic in the oil, then stir in the curry powder.',
      'Add the lentils, tomatoes and three cups of water per cup of lentils. Simmer 30 minutes until soft.',
      'Stir in the spinach until hot. Serve over rice with yogurt.',
    ]),
  recipe('chicken-fajita', 'Chicken fajita bowl', 'dl', 20, 40, 4, 'cb',
    'chicken_breast:140 bell_peppers:120 onions:60 brown_rice:60 black_beans:100 salsa:30 avocado:40 olive_oil:8 chili_powder:2 cumin:1', [
      'Cook the rice. Slice the chicken, peppers and onion and toss with the oil and spices.',
      'Roast at 425°F for 20 minutes, to 165°F.',
      'Serve over the rice and beans with avocado and salsa.',
    ]),
  recipe('pulled-pork-potatoes', 'Pulled pork with roast potatoes and slaw', 'd', 25, 300, 3, 'cb',
    'pork_shoulder:150 potatoes:300 cabbage:130 carrots:60 greek_yogurt:40 mayo:6 tomato_paste:15 honey:5 canola_oil:8 salt:1', [
      'Slow-cook the pork with the tomato paste, honey and a cup of water to at least 195°F. Shred.',
      'Roast the cubed potatoes in the oil at 425°F for 35 minutes.',
      'Toss the cabbage and carrot with the yogurt and mayonnaise.',
    ]),
  recipe('tofu-stir-fry', 'Peanut tofu and broccoli stir-fry', 'dl', 20, 40, 2, 'cb',
    'tofu:200 brown_rice:70 fz_broccoli:170 carrots:70 soy_sauce:7 peanut_butter:14 canola_oil:8 garlic:4 honey:4', [
      'Cook the rice. Press and cube the tofu, then brown it in the oil for 10 minutes.',
      'Add the carrots and broccoli and cook until crisp-tender.',
      'Stir the soy sauce, peanut butter, honey and garlic with a splash of hot water and toss through.',
    ]),
  recipe('burger-night', 'Burgers with oven fries and salad', 'd', 25, 45, 4, 'c',
    'ground_beef:125 ww_bread:75 cheddar:15 romaine:80 tomatoes:80 potatoes:240 canola_oil:9 salt:1', [
      'Cut the potatoes into fries, toss with the oil, and roast at 425°F for 35 minutes.',
      'Shape the beef into patties and cook to 160°F, topping with cheddar.',
      'Serve on toasted bread with a side salad of romaine and tomato.',
    ]),
  recipe('meatballs-mash', 'Meatballs, mash and green beans', 'd', 25, 45, 2, 'cb',
    'ground_beef:105 oats:18 eggs:15 milk:60 potatoes:290 fz_green_beans:170 tomato_paste:15 butter:6 garlic:3 salt:1', [
      'Mix the beef, oats, eggs, garlic and half the tomato paste. Shape and bake at 400°F for 20 minutes, to 160°F.',
      'Boil the potatoes and mash with the milk and butter.',
      'Steam the green beans. Thin the remaining tomato paste with hot water for a quick sauce.',
    ]),
  recipe('tuna-pasta', 'Creamy tuna and pea pasta', 'dl', 15, 25, 1, 'cb',
    'tuna_can:100 ww_pasta:85 fz_peas:120 milk:140 cheddar:28 onions:40 butter:5 ww_flour:6', [
      'Soften the onion in the butter, stir in the flour, then whisk in the milk until thick.',
      'Melt in the cheddar. Boil the pasta, adding the peas for the last 2 minutes.',
      'Fold everything together with the drained tuna until hot.',
    ]),
  recipe('chicken-parm', 'Chicken parmesan with broccoli', 'd', 25, 45, 4, 'c',
    'chicken_breast:140 pasta:70 marinara:120 mozzarella:32 broccoli:180 olive_oil:6 oregano:1', [
      'Pound the chicken thin and sear in the oil.',
      'Top with half the marinara, the oregano and mozzarella. Bake at 400°F for 12 minutes, to 165°F.',
      'Serve with the pasta, remaining sauce and steamed broccoli.',
    ]),
  recipe('stuffed-peppers', 'Turkey stuffed peppers', 'd', 25, 60, 3, 'cb',
    'ground_turkey:105 bell_peppers:200 brown_rice:50 diced_tomatoes:110 black_beans:90 mozzarella:28 onions:35 chili_powder:2', [
      'Cook the rice. Brown the turkey with the onion and chili powder to 165°F.',
      'Stir in the rice, tomatoes and beans and fill the halved peppers.',
      'Top with the mozzarella and bake at 375°F for 30 minutes.',
    ]),
  recipe('shrimp-quinoa', 'Garlic shrimp with quinoa, spinach and feta', 'd', 20, 30, 5, 'c',
    'shrimp:150 quinoa:75 spinach:100 tomatoes:120 feta:22 olive_oil:11 garlic:4 lemon_juice:10', [
      'Rinse and cook the quinoa. Thaw the shrimp in cold water.',
      'Cook the garlic and shrimp in the oil until pink and firm. Add the tomatoes and spinach until wilted.',
      'Toss with the quinoa and lemon and top with feta.',
    ]),
  recipe('potato-frittata', 'Potato and pepper frittata with salad', 'dl', 20, 35, 1, 'cb',
    'eggs:130 potatoes:200 bell_peppers:70 onions:40 fz_spinach:60 cheddar:18 romaine:80 olive_oil:9 lemon_juice:5 ww_bread:45', [
      'Brown the sliced potatoes with the onion and pepper in most of the oil. Stir in the spinach.',
      'Pour in the beaten eggs and cheddar. Bake at 375°F for 15 minutes, to 160°F.',
      'Serve with bread and romaine dressed with the remaining oil and lemon.',
    ]),
  recipe('bean-enchiladas', 'Black bean and spinach enchiladas', 'dl', 20, 45, 2, 'cb',
    'corn_tortilla:90 black_beans:150 mozzarella:38 crushed_tomatoes:120 fz_corn:70 fz_spinach:90 greek_yogurt:45 chili_powder:3 cumin:1 onions:30', [
      'Simmer the crushed tomatoes with the spices for 10 minutes to make the sauce.',
      'Fill the tortillas with the beans, corn, spinach and onion. Cover with sauce and mozzarella.',
      'Bake at 375°F for 20 minutes and serve with yogurt.',
    ]),
  recipe('roast-salmon-potato', 'Roast salmon with potatoes and broccoli', 'd', 15, 45, 5, 'c',
    'salmon:160 potatoes:290 broccoli:180 olive_oil:6 lemon_juice:10 garlic_powder:1 salt:1', [
      'Thaw the salmon in the fridge overnight. Roast the cubed potatoes in the oil at 425°F for 20 minutes.',
      'Add the broccoli and salmon and roast 12 to 15 minutes more, until the salmon reaches 145°F.',
      'Finish with lemon.',
    ]),
  recipe('beef-broccoli', 'Beef and broccoli over rice', 'd', 20, 30, 4, 'c',
    'beef_chuck:135 white_rice:75 fz_broccoli:200 carrots:50 soy_sauce:8 canola_oil:11 garlic:4 honey:4', [
      'Cook the rice. Slice the beef very thin across the grain.',
      'Sear the beef in the hot oil in batches, to at least 145°F. Set aside.',
      'Cook the carrots, broccoli and garlic, then return the beef with the soy sauce and honey.',
    ]),
  recipe('tilapia-rice', 'Baked tilapia with peas and rice', 'd', 10, 30, 2, 'c',
    'tilapia:170 white_rice:75 fz_peas:140 butter:9 lemon_juice:10 garlic_powder:1 salt:1 carrots:80', [
      'Thaw the fish in the fridge. Cook the rice, stirring in the peas at the end.',
      'Bake the fish at 400°F for 12 minutes, to 145°F.',
      'Steam the carrots. Finish the fish with melted butter, garlic and lemon.',
    ]),

  // ---- Snacks -----------------------------------------------------------------------------------------------------
  recipe('apple-pb', 'Apple with peanut butter', 's', 3, 3, 2, '',
    'apples:160 peanut_butter:28', ['Slice the apple and dip it in the peanut butter.']),
  recipe('blueberry-yogurt', 'Yogurt with blueberries and almonds', 's', 3, 3, 3, '',
    'greek_yogurt:170 fz_blueberries:90 almonds:12 honey:6', [
      'Thaw the blueberries, spoon over the yogurt, and top with almonds and honey.',
    ]),
  recipe('cottage-orange', 'Cottage cheese and orange', 's', 3, 3, 2, '',
    'cottage_cheese:170 oranges:170 bran_flakes:10', [
      'Top the cottage cheese with orange segments and a sprinkle of bran flakes.',
    ]),
  recipe('hummus-veg', 'Hummus with carrots and peppers', 's', 5, 5, 3, '',
    'hummus:50 carrots:100 bell_peppers:70 ww_tortilla:22', [
      'Slice the vegetables. Toast the tortilla and break it into chips. Dip in the hummus.',
    ]),
  recipe('trail-mix', 'Almond raisin trail mix', 's', 2, 2, 3, '',
    'almonds:26 raisins:26 dark_chocolate:6', ['Mix the almonds, raisins and chopped chocolate.']),
  recipe('banana-milk', 'Banana and a glass of milk', 's', 1, 1, 1, '',
    'bananas:120 milk:260', ['Peel, pour, done.']),
  recipe('eggs-grapes', 'Boiled eggs and grapes', 's', 5, 15, 3, 'cb',
    'eggs:90 grapes:160', ['Boil the eggs for 10 minutes and cool. Serve with grapes.']),
  recipe('popcorn-cheese', 'Popcorn, cheddar and apple', 's', 5, 8, 1, '',
    'popcorn:20 cheddar:18 apples:140', [
      'Pop the corn in a covered pan or paper bag. Serve with cheddar and apple slices.',
    ]),
  recipe('edamame-orange', 'Edamame and orange', 's', 5, 8, 2, 'c',
    'edamame:130 oranges:170', ['Steam the edamame for 5 minutes. Serve with an orange.']),
  recipe('strawberry-smoothie', 'Strawberry banana smoothie', 's', 5, 5, 2, '',
    'milk:220 fz_strawberries:140 greek_yogurt:70 bananas:60', ['Blend everything until smooth.']),
  recipe('oat-bars', 'Banana oat bars with milk', 's', 10, 35, 1, 'cb',
    'oats:30 bananas:40 peanut_butter:8 raisins:8 eggs:8 milk:150', [
      'Mash the banana and mix with the oats, peanut butter, raisins and egg.',
      'Press into a pan and bake at 350°F for 20 minutes. Cool and cut. Serve with milk.',
    ]),
  recipe('roast-chickpeas', 'Roasted chickpeas and an orange', 's', 5, 35, 1, 'cb',
    'chickpeas:120 olive_oil:4 cumin:1 oranges:130', [
      'Drain and dry the chickpeas and toss with the oil and cumin.',
      'Roast at 400°F for 30 minutes until crisp. Serve with an orange.',
    ]),
];
