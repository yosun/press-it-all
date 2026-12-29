extends Control

const PressDrawing = preload("res://press_drawing.gd")

var frames: Array = []
var position_seconds := 0.0
var playing := false
var gap_min := 0.0
var gap_max := 1.0
var graph
var status: Label
var play_button: Button
var seek: HSlider

func _ready() -> void:
	var column := VBoxContainer.new()
	column.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	column.add_theme_constant_override("separation", 8)
	add_child(column)
	var heading := Label.new()
	heading.text = "Press It All · timeline viewer"
	heading.add_theme_font_size_override("font_size", 24)
	column.add_child(heading)
	graph = PressDrawing.new()
	graph.size_flags_vertical = Control.SIZE_EXPAND_FILL
	graph.custom_minimum_size = Vector2(0, 300)
	column.add_child(graph)
	status = Label.new()
	status.text = "Loading timeline…"
	column.add_child(status)
	seek = HSlider.new()
	seek.step = 0.001
	seek.editable = false
	seek.value_changed.connect(_on_seek)
	column.add_child(seek)
	var row := HBoxContainer.new()
	column.add_child(row)
	play_button = Button.new()
	play_button.text = "Play"
	play_button.disabled = true
	play_button.pressed.connect(_toggle)
	row.add_child(play_button)
	var reset := Button.new()
	reset.text = "Reset"
	reset.pressed.connect(_reset)
	row.add_child(reset)
	_load_timeline()

func _load_timeline() -> void:
	if not FileAccess.file_exists("res://timeline.json"):
		status.text = "Missing timeline.json. Copy the generated timeline into this project."
		return
	var json := JSON.new()
	if json.parse(FileAccess.get_file_as_string("res://timeline.json")) != OK:
		status.text = "Could not parse timeline.json: " + json.get_error_message()
		return
	var data: Variant = json.data
	if not (data is Dictionary) or data.get("format") != "press-it-all.timeline" or data.get("version") != 1 or not (data.get("frames") is Array):
		status.text = "Unsupported timeline format."
		return
	if not (data.get("key") is String) or data["key"].is_empty():
		status.text = "The timeline needs a setup key."
		return
	var input: Array = data["frames"]
	if input.size() < 2:
		status.text = "The timeline needs at least two frames."
		return
	var previous := -INF
	for frame in input:
		if not (frame is Dictionary):
			status.text = "Invalid timeline frame."
			return
		for field in ["time_seconds", "gap_mm", "force_n", "work_j"]:
			var value: Variant = frame.get(field)
			if not (value is int or value is float) or not is_finite(float(value)):
				status.text = "Invalid timeline field: " + field
				return
		var time := float(frame["time_seconds"])
		if time <= previous or (previous == -INF and time != 0.0) or float(frame["gap_mm"]) < 0:
			status.text = "Expected increasing times from zero and a nonnegative gap."
			return
		previous = time
	frames = input
	gap_min = float(frames[0]["gap_mm"])
	gap_max = gap_min
	for frame in frames:
		gap_min = minf(gap_min, float(frame["gap_mm"]))
		gap_max = maxf(gap_max, float(frame["gap_mm"]))
	seek.min_value = float(frames[0]["time_seconds"])
	seek.max_value = float(frames[-1]["time_seconds"])
	seek.editable = true
	play_button.disabled = false
	_reset()

func _process(delta: float) -> void:
	if not playing:
		return
	position_seconds = minf(position_seconds + delta, seek.max_value)
	if position_seconds >= seek.max_value:
		playing = false
		play_button.text = "Play"
	_display_frame()

func _toggle() -> void:
	if frames.is_empty():
		return
	if not playing and position_seconds >= seek.max_value:
		position_seconds = seek.min_value
	playing = not playing
	play_button.text = "Pause" if playing else "Play"
	_display_frame()

func _reset() -> void:
	if frames.is_empty():
		return
	playing = false
	play_button.text = "Play"
	position_seconds = seek.min_value
	_display_frame()

func _on_seek(value: float) -> void:
	if not frames.is_empty():
		position_seconds = value
		_display_frame()

func _display_frame() -> void:
	# Binary search keeps seeking responsive for long or irregular timelines.
	var low := 0
	var high := frames.size() - 1
	while high - low > 1:
		var mid := (low + high) >> 1
		if float(frames[mid]["time_seconds"]) <= position_seconds:
			low = mid
		else:
			high = mid
	var a: Dictionary = frames[low]
	var b: Dictionary = frames[high]
	var weight := clampf((position_seconds - float(a["time_seconds"])) / (float(b["time_seconds"]) - float(a["time_seconds"])), 0.0, 1.0)
	var gap := lerpf(float(a["gap_mm"]), float(b["gap_mm"]), weight)
	var force := lerpf(float(a["force_n"]), float(b["force_n"]), weight)
	var work := lerpf(float(a["work_j"]), float(b["work_j"]), weight)
	graph.gap_fraction = (gap - gap_min) / (gap_max - gap_min) if gap_max > gap_min else 0.5
	graph.queue_redraw()
	status.text = "Time %.2f s   |   Gap %.2f mm   |   Force %.1f N   |   Work %.1f J" % [position_seconds, gap, force, work]
	seek.set_value_no_signal(position_seconds)
