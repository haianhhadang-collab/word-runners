// Phát giọng thu sẵn: voice/<từ>.ogg; không có tệp thì để hàm gọi tự đọc bằng giọng máy.
(function () {
  var CO = {"angry":1,"ant":1,"apple":1,"arm":1,"arrow":1,"artist":1,"astronaut":1,"baby":1,"back":1,"bag":1,"ball":1,"balloon":1,"banana":1,"bath":1,"bear":1,"bed":1,"bee":1,"beetle":1,"bike":1,"bird":1,"black":1,"blocks":1,"blue":1,"boat":1,"book":1,"boots":1,"boy":1,"brain":1,"bread":1,"broccoli":1,"brother":1,"brown":1,"builder":1,"bus":1,"butterfly":1,"cake":1,"candy":1,"cap":1,"car":1,"carrot":1,"cat":1,"caterpillar":1,"chair":1,"cheese":1,"cherry":1,"chicken":1,"circle":1,"clap":1,"climb":1,"clock":1,"cloud":1,"coat":1,"coconut":1,"cold":1,"computer":1,"cook":1,"cookie":1,"corn":1,"cow":1,"crab":1,"crayon":1,"cricket":1,"crocodile":1,"cross":1,"cucumber":1,"cup":1,"dance":1,"diamond":1,"doctor":1,"dog":1,"doll":1,"dolphin":1,"door":1,"down":1,"dress":1,"drink":1,"drum":1,"duck":1,"ear":1,"eat":1,"egg":1,"eggplant":1,"eight":1,"elephant":1,"eleven":1,"eye":1,"face":1,"family":1,"farmer":1,"father":1,"finger":1,"fire":1,"firefighter":1,"fish":1,"five":1,"flower":1,"fly":1,"foot":1,"four":1,"fox":1,"friend":1,"frog":1,"garlic":1,"giraffe":1,"girl":1,"glasses":1,"gloves":1,"go":1,"goat":1,"grandma":1,"grandpa":1,"grape":1,"gray":1,"green":1,"guitar":1,"hair":1,"hand":1,"happy":1,"hat":1,"heart":1,"helicopter":1,"horse":1,"hot":1,"house":1,"hundred":1,"hungry":1,"ice-cream":1,"in":1,"jeans":1,"jellyfish":1,"juice":1,"jump":1,"kangaroo":1,"key":1,"kite":1,"kiwi":1,"ladybug":1,"lamp":1,"leaf":1,"left":1,"leg":1,"lemon":1,"lion":1,"love":1,"mango":1,"milk":1,"monkey":1,"moon":1,"mosquito":1,"mother":1,"motorbike":1,"mountain":1,"mouse":1,"mouth":1,"mushroom":1,"nine":1,"noodles":1,"nose":1,"notebook":1,"octopus":1,"one":1,"onion":1,"orange":1,"out":1,"oval":1,"paint":1,"panda":1,"paper":1,"peach":1,"pear":1,"peas":1,"pen":1,"pencil":1,"penguin":1,"pepper":1,"phone":1,"pig":1,"pilot":1,"pineapple":1,"pink":1,"pizza":1,"plane":1,"police":1,"potato":1,"purple":1,"puzzle":1,"rabbit":1,"rain":1,"rainbow":1,"read":1,"rectangle":1,"red":1,"rice":1,"ride":1,"right":1,"robot":1,"rocket":1,"ruler":1,"run":1,"sad":1,"scared":1,"scarf":1,"school":1,"scientist":1,"scissors":1,"sea":1,"seal":1,"seven":1,"shark":1,"sheep":1,"shell":1,"ship":1,"shirt":1,"shoes":1,"shrimp":1,"sick":1,"sing":1,"singer":1,"sister":1,"six":1,"sleep":1,"sleepy":1,"snail":1,"snake":1,"snow":1,"socks":1,"sofa":1,"soup":1,"spider":1,"square":1,"squid":1,"star":1,"stop":1,"strawberry":1,"sun":1,"surprised":1,"swim":1,"taxi":1,"teacher":1,"teddy-bear":1,"television":1,"ten":1,"three":1,"tiger":1,"tired":1,"tomato":1,"tongue":1,"tooth":1,"top":1,"train":1,"tree":1,"triangle":1,"truck":1,"turn":1,"turtle":1,"twelve":1,"twenty":1,"two":1,"up":1,"water":1,"watermelon":1,"wave":1,"whale":1,"white":1,"wind":1,"window":1,"worm":1,"write":1,"yellow":1,"yo-yo":1,"zebra":1};
  var thieu = {}, dang = null;
  function ten(t) { return String(t || "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); }
  window.VoiceFile = {
    boQua: false,
    // Trả true nếu đã nhận phát bằng tệp; lỗi tệp thì gọi duPhong để đọc bằng giọng máy.
    play: function (text, duPhong) {
      if (this.boQua || typeof Audio !== "function") return false;
      var k = ten(text);
      if (!k || !CO[k] || thieu[k]) return false;
      var xong = false;
      function hong() {
        if (xong) return; xong = true; thieu[k] = true;
        window.VoiceFile.boQua = true;
        try { if (duPhong) duPhong(); } finally { window.VoiceFile.boQua = false; }
      }
      try {
        if (dang) { dang.pause(); }
        if (window.speechSynthesis) { try { speechSynthesis.cancel(); } catch (e) { } }
        var a = new Audio("voice/" + k + ".ogg");
        a.onerror = hong;
        dang = a;
        var p = a.play();
        if (p && p.catch) p.catch(function (e) { if (!(e && e.name === "NotAllowedError")) hong(); });
      } catch (e) { hong(); }
      return true;
    }
  };
})();
